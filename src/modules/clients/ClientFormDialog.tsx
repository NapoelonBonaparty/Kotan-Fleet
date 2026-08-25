import { useEffect, useState, type FormEvent } from "react";
import { IdCard, ImagePlus, Loader2, UserRound } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/context/AuthContext";
import { COLLECTIONS } from "@/lib/collections";
import { actualizarCliente, crearCliente, setFotoPerfilCliente, type ClienteFormData } from "@/services/clienteService";
import { subirEvidenciaComprimida } from "@/services/evidenciaService";
import type { LecturaIne } from "@/services/ineOcrService";
import { isValidCorreo, isValidCurp, isValidRfc, isValidTelefono } from "@/utils/validators";
import { EvidenciasSection, type GrupoEvidencia } from "@/modules/clients/EvidenciasSection";
import { IneScanButton } from "@/modules/clients/IneScanButton";
import type { Cliente, EstatusCliente, TipoCliente } from "@/types";

const GRUPOS_EVIDENCIAS_CLIENTE: GrupoEvidencia[] = [
  { tipo: "INE", etiqueta: "INE", icono: IdCard },
  { tipo: "Vehiculo", etiqueta: "Vehículo / otras fotos", icono: ImagePlus },
];

const TIPOS_CLIENTE: TipoCliente[] = ["Particular", "Flotillero", "Empresarial"];

const VACIO: ClienteFormData = {
  nombreCompleto: "",
  empresaRazonSocial: "",
  rfc: "",
  telefono: "",
  correo: "",
  direccion: "",
  curp: "",
  fechaNacimientoStr: "",
  tipoCliente: "Particular",
  estatus: "Activo",
};

interface ClientFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null = creando un cliente nuevo; un Cliente = editándolo. */
  cliente: Cliente | null;
  onSaved?: () => void;
}

export function ClientFormDialog({ open, onOpenChange, cliente, onSaved }: ClientFormDialogProps) {
  const { firebaseUser } = useAuth();
  const [form, setForm] = useState<ClienteFormData>(VACIO);
  const [guardando, setGuardando] = useState(false);
  /** Id del cliente recién creado en esta misma sesión del diálogo (aún sin cerrar), para poder
   *  mostrar la sección de Evidencias inmediatamente después de crear, sin cerrar y reabrir. */
  const [clienteCreadoId, setClienteCreadoId] = useState<string | null>(null);
  /** Vista previa optimista del avatar — se llena al escanear una INE, antes de que la
   *  suscripción a Firestore refleje el nuevo fotoPerfilDataUrl. */
  const [fotoPerfilPreview, setFotoPerfilPreview] = useState<string | null>(null);
  /** Cuando se escanea una INE ANTES de crear el cliente (sin id todavía), la lectura se guarda
   *  aquí y se persiste justo después de crearCliente — ver handleSubmit. */
  const [ineParaGuardarAlCrear, setIneParaGuardarAlCrear] = useState<LecturaIne | null>(null);
  const esEdicion = !!cliente;
  const clienteIdEfectivo = cliente?.id ?? clienteCreadoId;

  useEffect(() => {
    if (open) {
      setClienteCreadoId(null);
      setIneParaGuardarAlCrear(null);
      setFotoPerfilPreview(cliente?.fotoPerfilDataUrl ?? null);
      setForm(
        cliente
          ? {
              nombreCompleto: cliente.nombreCompleto,
              empresaRazonSocial: cliente.empresaRazonSocial ?? "",
              rfc: cliente.rfc ?? "",
              telefono: cliente.telefono,
              correo: cliente.correo ?? "",
              direccion: cliente.direccion ?? "",
              curp: cliente.curp ?? "",
              fechaNacimientoStr: cliente.fechaNacimiento ? cliente.fechaNacimiento.toDate().toISOString().slice(0, 10) : "",
              tipoCliente: cliente.tipoCliente,
              estatus: cliente.estatus,
            }
          : VACIO,
      );
    }
  }, [open, cliente]);

  function update<K extends keyof ClienteFormData>(key: K, value: ClienteFormData[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function validar(): string | null {
    if (!form.nombreCompleto.trim()) return "El nombre completo es obligatorio.";
    if (!form.telefono.trim()) return "El teléfono es obligatorio.";
    if (!isValidTelefono(form.telefono)) return "El teléfono debe tener 10 dígitos.";
    if (form.correo && !isValidCorreo(form.correo)) return "El correo no tiene un formato válido.";
    if (form.rfc && !isValidRfc(form.rfc)) return "El RFC no tiene un formato válido (12-13 caracteres).";
    if (form.curp && !isValidCurp(form.curp)) return "El CURP no tiene un formato válido (18 caracteres).";
    return null;
  }

  /**
   * Se llama cuando IneScanButton termina de leer una foto de INE. Solo rellena los campos que
   * el usuario dejó vacíos (nunca pisa lo que ya escribió a mano) y, si el cliente ya existe
   * (editando, o ya se creó en esta misma sesión del diálogo), guarda de una vez la foto completa
   * como evidencia y el recorte de rostro como avatar. Si todavía no existe (alta nueva, antes de
   * enviar el formulario), lo deja en memoria para guardarlo justo después de crearCliente.
   */
  async function manejarIneDetectada(lectura: LecturaIne) {
    setForm((prev) => ({
      ...prev,
      nombreCompleto: prev.nombreCompleto.trim() ? prev.nombreCompleto : (lectura.campos.nombreCompleto ?? prev.nombreCompleto),
      direccion: prev.direccion?.trim() ? prev.direccion : (lectura.campos.direccion ?? prev.direccion),
      curp: prev.curp?.trim() ? prev.curp : (lectura.campos.curp ?? prev.curp),
      fechaNacimientoStr: prev.fechaNacimientoStr?.trim() ? prev.fechaNacimientoStr : (lectura.campos.fechaNacimiento ?? prev.fechaNacimientoStr),
    }));

    if (lectura.fotoRostro) setFotoPerfilPreview(lectura.fotoRostro.dataUrl);

    if (clienteIdEfectivo) {
      try {
        await subirEvidenciaComprimida(COLLECTIONS.CLIENTES, clienteIdEfectivo, lectura.comprimida, "INE", { subidoPor: firebaseUser?.uid });
        if (lectura.fotoRostro) await setFotoPerfilCliente(clienteIdEfectivo, lectura.fotoRostro.dataUrl);
        toast.success("INE escaneada: se completaron los campos vacíos y se guardó como evidencia.");
      } catch (error) {
        console.error(error);
        toast.error("Se completaron los campos, pero no se pudo guardar la foto de la INE. Puedes subirla de nuevo abajo en Evidencias.");
      }
    } else {
      setIneParaGuardarAlCrear(lectura);
      toast.success("INE escaneada: se completaron los campos vacíos. La foto se guardará al crear el cliente.");
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const error = validar();
    if (error) {
      toast.error(error);
      return;
    }

    setGuardando(true);
    try {
      const datosLimpios: ClienteFormData = {
        ...form,
        rfc: form.rfc?.trim().toUpperCase() || undefined,
        correo: form.correo?.trim() || undefined,
        empresaRazonSocial: form.empresaRazonSocial?.trim() || undefined,
        direccion: form.direccion?.trim() || undefined,
        curp: form.curp?.trim().toUpperCase() || undefined,
        telefono: form.telefono.replace(/[\s-]/g, ""),
      };

      if (esEdicion && cliente) {
        const direccionCambio = (cliente.direccion ?? "") !== (datosLimpios.direccion ?? "");
        await actualizarCliente(cliente.id, datosLimpios, direccionCambio);
        toast.success("Cliente actualizado.");
        onOpenChange(false);
      } else {
        const nuevoId = await crearCliente(datosLimpios);
        toast.success("Cliente creado. Ya puedes agregar evidencias.");
        // No cerramos el diálogo: se queda abierto para mostrar la sección de Evidencias.
        setClienteCreadoId(nuevoId);

        if (ineParaGuardarAlCrear) {
          try {
            await subirEvidenciaComprimida(COLLECTIONS.CLIENTES, nuevoId, ineParaGuardarAlCrear.comprimida, "INE", {
              subidoPor: firebaseUser?.uid,
            });
            if (ineParaGuardarAlCrear.fotoRostro) await setFotoPerfilCliente(nuevoId, ineParaGuardarAlCrear.fotoRostro.dataUrl);
          } catch (error) {
            console.error(error);
            toast.error("El cliente se creó, pero no se pudo guardar la INE escaneada automáticamente. Puedes subirla de nuevo abajo.");
          } finally {
            setIneParaGuardarAlCrear(null);
          }
        }
      }
      onSaved?.();
    } catch (error) {
      console.error(error);
      toast.error("No se pudo guardar el cliente. Revisa tu conexión a Firebase e intenta de nuevo.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>{esEdicion ? "Editar cliente" : clienteCreadoId ? "Cliente creado" : "Nuevo cliente"}</DialogTitle>
            <DialogDescription>
              {esEdicion
                ? "Actualiza los datos del cliente."
                : clienteCreadoId
                  ? "Agrega la INE u otras fotos si las necesitas, y cierra cuando termines."
                  : "Captura los datos del cliente para darlo de alta."}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-4">
            <fieldset disabled={!!clienteCreadoId} className="grid gap-4 sm:grid-cols-2">
              <div className="flex items-center gap-3 sm:col-span-2">
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-full border bg-muted">
                  {fotoPerfilPreview ? (
                    <img src={fotoPerfilPreview} alt="Foto de perfil del cliente" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                      <UserRound className="h-6 w-6" />
                    </div>
                  )}
                </div>
                <div className="flex-1">
                  <IneScanButton onDetectado={manejarIneDetectada} />
                </div>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="nombreCompleto">Nombre completo *</Label>
                <Input
                  id="nombreCompleto"
                  value={form.nombreCompleto}
                  onChange={(e) => update("nombreCompleto", e.target.value)}
                  placeholder="Nombre y apellidos"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="tipoCliente">Tipo de cliente</Label>
                <Select value={form.tipoCliente} onValueChange={(v) => update("tipoCliente", v as TipoCliente)}>
                  <SelectTrigger id="tipoCliente">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TIPOS_CLIENTE.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {esEdicion && (
                <div className="space-y-1.5">
                  <Label htmlFor="estatus">Estatus</Label>
                  <Select value={form.estatus} onValueChange={(v) => update("estatus", v as EstatusCliente)}>
                    <SelectTrigger id="estatus">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Activo">Activo</SelectItem>
                      <SelectItem value="Inactivo">Inactivo</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              {form.tipoCliente !== "Particular" && (
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="empresaRazonSocial">Empresa / razón social</Label>
                  <Input
                    id="empresaRazonSocial"
                    value={form.empresaRazonSocial}
                    onChange={(e) => update("empresaRazonSocial", e.target.value)}
                    placeholder="Razón social"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="telefono">Teléfono *</Label>
                <Input
                  id="telefono"
                  value={form.telefono}
                  onChange={(e) => update("telefono", e.target.value)}
                  placeholder="9631234567"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="correo">Correo</Label>
                <Input
                  id="correo"
                  type="email"
                  value={form.correo}
                  onChange={(e) => update("correo", e.target.value)}
                  placeholder="cliente@correo.com"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="rfc">RFC</Label>
                <Input
                  id="rfc"
                  value={form.rfc}
                  onChange={(e) => update("rfc", e.target.value.toUpperCase())}
                  placeholder="XAXX010101000"
                  className="uppercase"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="curp">CURP</Label>
                <Input
                  id="curp"
                  value={form.curp}
                  onChange={(e) => update("curp", e.target.value.toUpperCase())}
                  placeholder="XXXX000000XXXXXX00"
                  className="uppercase"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="fechaNacimiento">Fecha de nacimiento</Label>
                <Input
                  id="fechaNacimiento"
                  type="date"
                  value={form.fechaNacimientoStr}
                  onChange={(e) => update("fechaNacimientoStr", e.target.value)}
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="direccion">Dirección</Label>
                <Textarea
                  id="direccion"
                  value={form.direccion}
                  onChange={(e) => update("direccion", e.target.value)}
                  placeholder="Calle, número, colonia, ciudad"
                  rows={2}
                />
                <p className="text-xs text-muted-foreground">
                  Se usa para ubicar al cliente en el mapa de flota (no es rastreo en tiempo real).
                </p>
              </div>
            </fieldset>

            {clienteIdEfectivo && (
              <EvidenciasSection parentCollection={COLLECTIONS.CLIENTES} parentId={clienteIdEfectivo} grupos={GRUPOS_EVIDENCIAS_CLIENTE} />
            )}
          </div>

          <DialogFooter>
            {clienteCreadoId ? (
              <Button type="button" onClick={() => onOpenChange(false)}>
                Listo
              </Button>
            ) : (
              <>
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={guardando}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={guardando}>
                  {guardando && <Loader2 className="h-4 w-4 animate-spin" />}
                  {esEdicion ? "Guardar cambios" : "Crear cliente"}
                </Button>
              </>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
