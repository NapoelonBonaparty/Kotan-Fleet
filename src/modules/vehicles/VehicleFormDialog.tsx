import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Camera, ImagePlus, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { CampoError, propsInvalido } from "@/components/common/CampoError";
import { ConfirmarDescarte } from "@/components/common/ConfirmarDescarte";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/context/AuthContext";
import { useCierreSeguro } from "@/hooks/useCierreSeguro";
import { useErroresCampo } from "@/hooks/useErroresCampo";
import { COLLECTIONS } from "@/lib/collections";
import { MARCA_OTRA, MARCAS_VEHICULO, MODELO_OTRO, MODELOS_POR_MARCA } from "@/data/vehiculosCatalogo";
import { EvidenciasSection, type GrupoEvidencia } from "@/modules/clients/EvidenciasSection";
import { subirEvidenciaComprimida } from "@/services/evidenciaService";
import { leerPlacaDesdeImagen } from "@/services/plateOcrService";
import { actualizarVehiculo, crearVehiculo, placaExists, type VehiculoFormData } from "@/services/vehiculoService";
import { decodeVin } from "@/services/vinService";
import { hoyISO } from "@/utils/format";
import { isValidPlaca, isValidVin, normalizePlaca } from "@/utils/validators";
import type { CompressedImage } from "@/utils/imageCompression";
import { TIPO_VEHICULO_LABELS, TIPOS_VEHICULO } from "@/types";
import type { Cliente, EstatusVehiculo, TipoVehiculo, Vehiculo } from "@/types";

const ANIO_ACTUAL = new Date().getFullYear();

const GRUPOS_EVIDENCIAS_VEHICULO: GrupoEvidencia[] = [
  { tipo: "Placa", etiqueta: "Placa", icono: Camera },
  { tipo: "Vehiculo", etiqueta: "Fotos del vehículo", icono: ImagePlus },
];

const vacio = (clienteIdPorDefecto?: string): VehiculoFormData => ({
  placas: "",
  numeroEconomico: "",
  marca: "",
  modelo: "",
  anio: ANIO_ACTUAL,
  color: "",
  numeroSerieVin: "",
  tipoVehiculo: "Particular",
  clienteId: clienteIdPorDefecto ?? "",
  estatus: "Activo",
  kilometrajeActual: undefined,
  cuotaMensual: undefined,
  fechaInicioCobroStr: "",
});

interface VehicleFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null = creando un vehículo nuevo; un Vehiculo = editándolo. */
  vehiculo: Vehiculo | null;
  clientes: Cliente[];
  onSaved?: () => void;
}

type CampoVehiculo = "placas" | "marca" | "modelo" | "anio" | "clienteId" | "numeroSerieVin";

export function VehicleFormDialog({ open, onOpenChange, vehiculo, clientes, onSaved }: VehicleFormDialogProps) {
  const { firebaseUser } = useAuth();
  const [form, setForm] = useState<VehiculoFormData>(vacio());
  const [guardando, setGuardando] = useState(false);
  /** true en cuanto la persona toca cualquier campo. Es lo que decide si preguntar al salir. */
  const [tocado, setTocado] = useState(false);
  /** Errores campo por campo. Antes se devolvía el primero en un toast: había que reenviar una vez
   *  por cada problema para irlos descubriendo de uno en uno. */
  const { errores, mostrar, limpiar, limpiarTodos } = useErroresCampo<CampoVehiculo>();
  /** Id del vehículo recién creado en esta misma sesión del diálogo, para mostrar Evidencias sin cerrar. */
  const [vehiculoCreadoId, setVehiculoCreadoId] = useState<string | null>(null);
  const esEdicion = !!vehiculo;
  const vehiculoIdEfectivo = vehiculo?.id ?? vehiculoCreadoId;

  // Marca/Modelo se capturan con un selector (evita typos tipo "Versa"/"Bersa"); "Otra/Otro"
  // revela un campo de texto libre para lo que no esté en el catálogo (ver vehiculosCatalogo.ts).
  const [marcaSeleccion, setMarcaSeleccion] = useState("");
  const [marcaPersonalizada, setMarcaPersonalizada] = useState("");
  const [modeloSeleccion, setModeloSeleccion] = useState("");
  const [modeloPersonalizada, setModeloPersonalizada] = useState("");
  const modelosDisponibles = marcaSeleccion && marcaSeleccion !== MARCA_OTRA ? (MODELOS_POR_MARCA[marcaSeleccion] ?? []) : [];

  // Foto de la placa: se lee con OCR al capturarla (precarga el campo "Placas") y se guarda como
  // evidencia hasta que el vehículo se guarde de verdad (crear o editar).
  const [leyendoPlaca, setLeyendoPlaca] = useState(false);
  const [placaEvidencia, setPlacaEvidencia] = useState<{ comprimida: CompressedImage } | null>(null);
  /** Tope de "Cobra desde": una fecha futura apagaba la facturación del vehículo en silencio. */
  const [topeFecha, setTopeFecha] = useState(hoyISO);
  const placaInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setTocado(false);
    setTopeFecha(hoyISO());
    limpiarTodos();

    if (vehiculo) {
      setForm({
        placas: vehiculo.placas,
        numeroEconomico: vehiculo.numeroEconomico ?? "",
        marca: vehiculo.marca,
        modelo: vehiculo.modelo,
        anio: vehiculo.anio,
        color: vehiculo.color ?? "",
        numeroSerieVin: vehiculo.numeroSerieVin ?? "",
        tipoVehiculo: vehiculo.tipoVehiculo,
        clienteId: vehiculo.clienteId,
        estatus: vehiculo.estatus,
        kilometrajeActual: vehiculo.kilometrajeActual,
        cuotaMensual: vehiculo.cuotaMensual,
        fechaInicioCobroStr: vehiculo.fechaInicioCobro ? vehiculo.fechaInicioCobro.toDate().toISOString().slice(0, 10) : "",
      });

      const marcaConocida = MARCAS_VEHICULO.includes(vehiculo.marca);
      setMarcaSeleccion(marcaConocida ? vehiculo.marca : MARCA_OTRA);
      setMarcaPersonalizada(marcaConocida ? "" : vehiculo.marca);

      const modelosDeMarca = marcaConocida ? (MODELOS_POR_MARCA[vehiculo.marca] ?? []) : [];
      const modeloConocido = modelosDeMarca.includes(vehiculo.modelo);
      setModeloSeleccion(modeloConocido ? vehiculo.modelo : MODELO_OTRO);
      setModeloPersonalizada(modeloConocido ? "" : vehiculo.modelo);
    } else {
      setForm(vacio());
      setMarcaSeleccion("");
      setMarcaPersonalizada("");
      setModeloSeleccion("");
      setModeloPersonalizada("");
    }

    setVehiculoCreadoId(null);
    setPlacaEvidencia(null);
  }, [open, vehiculo, limpiarTodos]);

  function update<K extends keyof VehiculoFormData>(key: K, value: VehiculoFormData[K]) {
    setTocado(true);
    limpiar(key as CampoVehiculo);
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function onMarcaSeleccionChange(value: string) {
    setMarcaSeleccion(value);
    setModeloSeleccion("");
    setModeloPersonalizada("");
    update("modelo", "");
    update("marca", value === MARCA_OTRA ? marcaPersonalizada.trim() : value);
  }

  function onMarcaPersonalizadaChange(value: string) {
    setMarcaPersonalizada(value);
    update("marca", value.trim());
  }

  function onModeloSeleccionChange(value: string) {
    setModeloSeleccion(value);
    update("modelo", value === MODELO_OTRO ? modeloPersonalizada.trim() : value);
  }

  function onModeloPersonalizadaChange(value: string) {
    setModeloPersonalizada(value);
    update("modelo", value.trim());
  }

  /** Autocompleta marca/modelo/año a partir del VIN — solo al crear, y nunca pisa datos ya capturados. */
  async function onVinBlur() {
    if (esEdicion) return;
    const vin = (form.numeroSerieVin ?? "").trim().toUpperCase();
    if (!isValidVin(vin)) return;

    try {
      const resultado = await decodeVin(vin);
      if (!resultado) return;
      let algoCompletado = false;

      if (resultado.marca && !form.marca.trim()) {
        const marcaEncontrada = MARCAS_VEHICULO.find((m) => m.toLowerCase() === resultado.marca!.toLowerCase());
        if (marcaEncontrada) {
          setMarcaSeleccion(marcaEncontrada);
          update("marca", marcaEncontrada);
          algoCompletado = true;

          if (resultado.modelo) {
            const modelos = MODELOS_POR_MARCA[marcaEncontrada] ?? [];
            const modeloEncontrado = modelos.find((m) => m.toLowerCase() === resultado.modelo!.toLowerCase());
            if (modeloEncontrado) {
              setModeloSeleccion(modeloEncontrado);
              update("modelo", modeloEncontrado);
            } else {
              setModeloSeleccion(MODELO_OTRO);
              setModeloPersonalizada(resultado.modelo);
              update("modelo", resultado.modelo);
            }
          }
        } else {
          setMarcaSeleccion(MARCA_OTRA);
          setMarcaPersonalizada(resultado.marca);
          update("marca", resultado.marca);
          algoCompletado = true;
        }
      }

      if (resultado.anio && form.anio === ANIO_ACTUAL) {
        update("anio", resultado.anio);
        algoCompletado = true;
      }

      if (algoCompletado) {
        toast.success("Se completaron algunos datos a partir del VIN — revisa que sean correctos.");
      }
    } catch (error) {
      // El VIN es solo un apoyo — si falla, se sigue capturando a mano sin interrumpir nada.
      console.warn(error);
    }
  }

  async function onPlacaFotoChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Solo se pueden subir imágenes.");
      return;
    }

    setLeyendoPlaca(true);
    try {
      const resultado = await leerPlacaDesdeImagen(file);
      setPlacaEvidencia({ comprimida: resultado.comprimida });
      if (resultado.placaSugerida) {
        update("placas", resultado.placaSugerida);
        toast.success(`Placa leída: ${resultado.placaSugerida}. Revisa que esté correcta.`);
      } else {
        toast.error("No se pudo leer la placa en la foto — escríbela manualmente. La foto se guardará de todos modos.");
      }
    } catch (error) {
      console.error(error);
      toast.error("No se pudo leer la foto de la placa. Puedes escribir las placas manualmente.");
    } finally {
      setLeyendoPlaca(false);
    }
  }

  async function guardarFotoPlacaSiHay(vehiculoId: string) {
    if (!placaEvidencia) return;
    try {
      await subirEvidenciaComprimida(COLLECTIONS.VEHICULOS, vehiculoId, placaEvidencia.comprimida, "Placa", { subidoPor: firebaseUser?.uid });
      setPlacaEvidencia(null);
    } catch (error) {
      console.error(error);
      toast.error("Se guardó el vehículo, pero no se pudo guardar la foto de la placa. Puedes subirla de nuevo abajo.");
    }
  }

  /** Devuelve TODOS los problemas de una vez, no el primero. */
  async function validar(): Promise<Partial<Record<CampoVehiculo, string>>> {
    const err: Partial<Record<CampoVehiculo, string>> = {};
    if (!form.placas.trim()) err.placas = "Las placas son obligatorias.";
    else if (!isValidPlaca(form.placas)) err.placas = "Entre 5 y 8 caracteres, sin espacios.";
    if (!form.marca.trim()) err.marca = "La marca es obligatoria.";
    if (!form.modelo.trim()) err.modelo = "El modelo es obligatorio.";
    if (!form.clienteId) err.clienteId = "Selecciona el cliente propietario.";
    if (form.anio < 1980 || form.anio > ANIO_ACTUAL + 1) err.anio = `Debe estar entre 1980 y ${ANIO_ACTUAL + 1}.`;
    if (form.numeroSerieVin && !isValidVin(form.numeroSerieVin)) {
      err.numeroSerieVin = "17 caracteres alfanuméricos, sin las letras I, O ni Q.";
    }

    // La consulta a Firestore solo se hace si lo demás ya está bien: no tiene caso cobrar una
    // lectura para un formulario que de todos modos no se va a guardar.
    if (Object.keys(err).length === 0 && (await placaExists(form.placas, vehiculo?.id))) {
      err.placas = "Ya existe otro vehículo con esas placas.";
    }
    return err;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setGuardando(true);
    try {
      const err = await validar();
      if (mostrar(err)) {
        toast.error(
          Object.keys(err).length === 1
            ? "Falta corregir un campo."
            : `Faltan ${Object.keys(err).length} campos por corregir.`,
        );
        return;
      }
      limpiarTodos();

      const datosLimpios: VehiculoFormData = {
        ...form,
        placas: normalizePlaca(form.placas),
        numeroEconomico: form.numeroEconomico?.trim() || undefined,
        color: form.color?.trim() || undefined,
        numeroSerieVin: form.numeroSerieVin?.trim().toUpperCase() || undefined,
        kilometrajeActual: form.kilometrajeActual || undefined,
      };

      if (esEdicion && vehiculo) {
        await actualizarVehiculo(vehiculo.id, datosLimpios);
        await guardarFotoPlacaSiHay(vehiculo.id);
        toast.success("Vehículo actualizado.");
        onOpenChange(false);
      } else {
        const nuevoId = await crearVehiculo(datosLimpios);
        await guardarFotoPlacaSiHay(nuevoId);
        toast.success("Vehículo creado. Ya puedes agregar más fotos si quieres.");
        // No cerramos el diálogo: se queda abierto para mostrar la sección de Evidencias.
        setVehiculoCreadoId(nuevoId);
      }
      onSaved?.();
    } catch (error) {
      console.error(error);
      toast.error("No se pudo guardar el vehículo. Revisa tu conexión a Firebase e intenta de nuevo.");
    } finally {
      setGuardando(false);
    }
  }

  const guarda = useCierreSeguro(tocado && !guardando, onOpenChange);

  return (
    <Dialog open={open} onOpenChange={guarda.alCambiarApertura}>
      <DialogContent
        // Al abrir, el foco va al primer campo real y no al botón de cerrar: quien captura empieza escribiendo.
        onOpenAutoFocus={(evento) => {
          evento.preventDefault();
          document.getElementById("placas")?.focus();
        }}
      >
        <form onSubmit={handleSubmit} noValidate>
          <DialogHeader>
            <DialogTitle>{esEdicion ? "Editar vehículo" : vehiculoCreadoId ? "Vehículo creado" : "Nuevo vehículo"}</DialogTitle>
            <DialogDescription>
              {esEdicion
                ? "Actualiza los datos del vehículo."
                : vehiculoCreadoId
                  ? "Agrega más fotos si las necesitas, y cierra cuando termines."
                  : "El GPS se asigna después de crear el vehículo, desde su fila en la tabla."}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-4">
            <fieldset disabled={!!vehiculoCreadoId} className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="placas">Placas *</Label>
                <div className="flex gap-2">
                  <Input
                    id="placas"
                    value={form.placas}
                    onChange={(e) => update("placas", e.target.value.toUpperCase())}
                    placeholder="ABC1234"
                    className="flex-1 uppercase"
                    {...propsInvalido("placas", errores.placas)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => placaInputRef.current?.click()}
                    disabled={leyendoPlaca}
                    title="Leer la placa desde una foto"
                  >
                    {leyendoPlaca ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                  </Button>
                </div>
                <input ref={placaInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onPlacaFotoChange} />
                <CampoError campo="placas" mensaje={errores.placas} />
                <p className="text-xs text-muted-foreground">Puedes tomarle una foto a la placa para intentar leerla — siempre revisa el resultado.</p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="numeroEconomico">Número económico</Label>
                <Input id="numeroEconomico" value={form.numeroEconomico} onChange={(e) => update("numeroEconomico", e.target.value)} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="marca">Marca *</Label>
                <Select value={marcaSeleccion} onValueChange={onMarcaSeleccionChange}>
                  <SelectTrigger id="marca" {...propsInvalido("marca", errores.marca)}>
                    <SelectValue placeholder="Selecciona una marca" />
                  </SelectTrigger>
                  <SelectContent>
                    {MARCAS_VEHICULO.map((m) => (
                      <SelectItem key={m} value={m}>
                        {m}
                      </SelectItem>
                    ))}
                    <SelectItem value={MARCA_OTRA}>{MARCA_OTRA}</SelectItem>
                  </SelectContent>
                </Select>
                {marcaSeleccion === MARCA_OTRA && (
                  <Input
                    value={marcaPersonalizada}
                    onChange={(e) => onMarcaPersonalizadaChange(e.target.value)}
                    placeholder="Escribe la marca"
                    className="mt-1.5"
                  />
                )}
                <CampoError campo="marca" mensaje={errores.marca} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="modelo">Modelo *</Label>
                {marcaSeleccion && marcaSeleccion !== MARCA_OTRA ? (
                  <>
                    <Select value={modeloSeleccion} onValueChange={onModeloSeleccionChange}>
                      <SelectTrigger id="modelo" {...propsInvalido("modelo", errores.modelo)}>
                        <SelectValue placeholder="Selecciona un modelo" />
                      </SelectTrigger>
                      <SelectContent>
                        {modelosDisponibles.map((m) => (
                          <SelectItem key={m} value={m}>
                            {m}
                          </SelectItem>
                        ))}
                        <SelectItem value={MODELO_OTRO}>{MODELO_OTRO}</SelectItem>
                      </SelectContent>
                    </Select>
                    {modeloSeleccion === MODELO_OTRO && (
                      <Input
                        value={modeloPersonalizada}
                        onChange={(e) => onModeloPersonalizadaChange(e.target.value)}
                        placeholder="Escribe el modelo"
                        className="mt-1.5"
                      />
                    )}
                  </>
                ) : (
                  <Input
                    id="modelo"
                    value={modeloPersonalizada}
                    onChange={(e) => onModeloPersonalizadaChange(e.target.value)}
                    placeholder={marcaSeleccion ? "Escribe el modelo" : "Primero elige la marca"}
                    disabled={!marcaSeleccion}
                    {...propsInvalido("modelo", errores.modelo)}
                  />
                )}
                <CampoError campo="modelo" mensaje={errores.modelo} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="anio">Año</Label>
                <Input
                  id="anio"
                  type="number"
                  // Antes era `Number(e.target.value)`: al borrar el contenido, Number("") es 0 y el
                  // campo volvía a pintar literalmente «0». El de kilometraje, dos secciones abajo,
                  // ya lo hacía bien — es el patrón que se copió.
                  value={form.anio || ""}
                  onChange={(e) => update("anio", e.target.value ? Number(e.target.value) : 0)}
                  min={1980}
                  max={ANIO_ACTUAL + 1}
                  {...propsInvalido("anio", errores.anio)}
                />
                <CampoError campo="anio" mensaje={errores.anio} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="color">Color</Label>
                <Input id="color" value={form.color} onChange={(e) => update("color", e.target.value)} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="tipoVehiculo">Tipo de vehículo</Label>
                <Select value={form.tipoVehiculo} onValueChange={(v) => update("tipoVehiculo", v as TipoVehiculo)}>
                  <SelectTrigger id="tipoVehiculo">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TIPOS_VEHICULO.map((t) => (
                      <SelectItem key={t} value={t}>
                        {TIPO_VEHICULO_LABELS[t]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {esEdicion && (
                <div className="space-y-1.5">
                  <Label htmlFor="estatusVehiculo">Estatus</Label>
                  <Select value={form.estatus} onValueChange={(v) => update("estatus", v as EstatusVehiculo)}>
                    <SelectTrigger id="estatusVehiculo">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Activo">Activo</SelectItem>
                      <SelectItem value="Inactivo">Inactivo</SelectItem>
                      <SelectItem value="En Taller">En Taller</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="clienteId">Cliente propietario *</Label>
                <Select value={form.clienteId} onValueChange={(v) => update("clienteId", v)}>
                  <SelectTrigger id="clienteId" {...propsInvalido("clienteId", errores.clienteId)}>
                    <SelectValue placeholder="Selecciona un cliente" />
                  </SelectTrigger>
                  <SelectContent>
                    {clientes.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.nombreCompleto}
                        {c.empresaRazonSocial ? ` — ${c.empresaRazonSocial}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <CampoError campo="clienteId" mensaje={errores.clienteId} />
                {clientes.length === 0 && (
                  <p className="text-xs text-warning">No hay clientes activos. Crea uno primero en el módulo de Clientes.</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="numeroSerieVin">VIN / número de serie</Label>
                <Input
                  id="numeroSerieVin"
                  value={form.numeroSerieVin}
                  onChange={(e) => update("numeroSerieVin", e.target.value.toUpperCase())}
                  onBlur={() => void onVinBlur()}
                  className="uppercase"
                  maxLength={17}
                  {...propsInvalido("numeroSerieVin", errores.numeroSerieVin)}
                />
                <CampoError campo="numeroSerieVin" mensaje={errores.numeroSerieVin} />
                <p className="text-xs text-muted-foreground">Si pones el VIN completo (17 caracteres), intentamos completar marca/modelo/año.</p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="kilometrajeActual">Kilometraje actual</Label>
                <Input
                  id="kilometrajeActual"
                  type="number"
                  min={0}
                  value={form.kilometrajeActual ?? ""}
                  onChange={(e) => update("kilometrajeActual", e.target.value ? Number(e.target.value) : undefined)}
                />
              </div>

              <div className="space-y-3 rounded-md border bg-muted/20 p-3 sm:col-span-2">
                <p className="text-xs font-medium text-muted-foreground">
                  Facturación del servicio de monitoreo (opcional) — solo llénalo si quieres que este vehículo aparezca en Finanzas.
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="cuotaMensual">Cuota mensual (MXN)</Label>
                    <Input
                      id="cuotaMensual"
                      type="number"
                      min={0}
                      step="0.01"
                      value={form.cuotaMensual ?? ""}
                      onChange={(e) => update("cuotaMensual", e.target.value ? Number(e.target.value) : undefined)}
                      placeholder="Sin cuota configurada"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="fechaInicioCobro">Cobra desde</Label>
                    <Input
                      id="fechaInicioCobro"
                      type="date"
                      value={form.fechaInicioCobroStr}
                      max={topeFecha}
                      onChange={(e) => update("fechaInicioCobroStr", e.target.value)}
                    />
                    <p className="text-xs text-muted-foreground">
                      Vacío = se usa la fecha en que se registró el vehículo. No puede ser futura: mientras no llegue
                      esa fecha, el vehículo no genera ningún adeudo.
                    </p>
                  </div>
                </div>
              </div>
            </fieldset>

            {vehiculoIdEfectivo && (
              <EvidenciasSection parentCollection={COLLECTIONS.VEHICULOS} parentId={vehiculoIdEfectivo} grupos={GRUPOS_EVIDENCIAS_VEHICULO} />
            )}
          </div>

          <DialogFooter>
            {vehiculoCreadoId ? (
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
                  {esEdicion ? "Guardar cambios" : "Crear vehículo"}
                </Button>
              </>
            )}
          </DialogFooter>
        </form>
      </DialogContent>

      <ConfirmarDescarte
        open={guarda.confirmandoDescarte}
        onOpenChange={guarda.setConfirmandoDescarte}
        onDescartar={guarda.descartar}
        que="los datos del vehículo"
      />
    </Dialog>
  );
}
