import { useEffect, useState, type FormEvent } from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/AuthContext";
import { COLLECTIONS } from "@/lib/collections";
import { EvidenciasSection, type GrupoEvidencia } from "@/modules/clients/EvidenciasSection";
import { desinstalarGpsDeVehiculo, instalarGpsEnVehiculo, listarGpsEnStock } from "@/services/gpsService";
import { actualizarMantenimiento, crearMantenimiento, type MantenimientoFormData } from "@/services/mantenimientoService";
import { listarStaffActivo } from "@/services/usuarioService";
import {
  ESTATUS_MANTENIMIENTO_LABELS,
  TIPO_SERVICIO_MANTENIMIENTO_LABELS,
  type DispositivoGps,
  type EstatusMantenimiento,
  type Mantenimiento,
  type TipoServicioMantenimiento,
  type Usuario,
  type Vehiculo,
} from "@/types";

const TIPOS_SERVICIO = Object.keys(TIPO_SERVICIO_MANTENIMIENTO_LABELS) as TipoServicioMantenimiento[];
const ESTATUS_LIST = Object.keys(ESTATUS_MANTENIMIENTO_LABELS) as EstatusMantenimiento[];

const GRUPOS_EVIDENCIAS_MANTENIMIENTO: GrupoEvidencia[] = [{ tipo: "Trabajo", etiqueta: "Fotos del trabajo", icono: ImagePlus }];

/** Tipos de servicio donde hay que elegir qué GPS se instaló al completar el trabajo. */
function necesitaGpsNuevo(tipo: TipoServicioMantenimiento): boolean {
  return tipo === "INSTALACION_NUEVA" || tipo === "CAMBIO_GPS";
}

/** Tipos de servicio donde hay que decidir qué pasa con el GPS que ya estaba puesto. */
function necesitaDestinoGpsViejo(tipo: TipoServicioMantenimiento): boolean {
  return tipo === "CAMBIO_GPS" || tipo === "DESMONTE";
}

const vacio = (tecnicoIdPorDefecto: string | null): MantenimientoFormData => ({
  vehiculoId: "",
  tipoServicio: "REVISION_PREVENTIVA",
  tecnicoId: tecnicoIdPorDefecto,
  observaciones: "",
  estatus: "PENDIENTE",
  fechaProgramadaStr: new Date().toISOString().slice(0, 10),
  gpsAnteriorId: null,
  gpsNuevoId: null,
});

interface MaintenanceFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null = creando un mantenimiento nuevo; un Mantenimiento = editándolo. */
  mantenimiento: Mantenimiento | null;
  vehiculos: Vehiculo[];
  dispositivosGps: DispositivoGps[];
  onSaved?: () => void;
}

export function MaintenanceFormDialog({ open, onOpenChange, mantenimiento, vehiculos, dispositivosGps, onSaved }: MaintenanceFormDialogProps) {
  const { firebaseUser } = useAuth();
  const [form, setForm] = useState<MantenimientoFormData>(vacio(null));
  const [guardando, setGuardando] = useState(false);
  const [mantenimientoCreadoId, setMantenimientoCreadoId] = useState<string | null>(null);

  const [tecnicos, setTecnicos] = useState<Usuario[]>([]);
  const [gpsEnStock, setGpsEnStock] = useState<DispositivoGps[]>([]);
  const [cargandoAuxiliares, setCargandoAuxiliares] = useState(false);
  const [gpsNuevoSeleccionado, setGpsNuevoSeleccionado] = useState("");
  const [destinoGpsViejo, setDestinoGpsViejo] = useState<"EN_STOCK" | "EN_REPARACION">("EN_STOCK");

  const esEdicion = !!mantenimiento;
  const mantenimientoIdEfectivo = mantenimiento?.id ?? mantenimientoCreadoId;
  const estatusOriginal = mantenimiento?.estatus ?? null;
  const transicionACompletado = form.estatus === "COMPLETADO" && estatusOriginal !== "COMPLETADO";

  const vehiculoSeleccionado = vehiculos.find((v) => v.id === form.vehiculoId);
  const gpsInstaladoActual = vehiculoSeleccionado?.gpsId ? dispositivosGps.find((d) => d.id === vehiculoSeleccionado.gpsId) : null;

  const mostrarGpsInteractivo = transicionACompletado && (necesitaGpsNuevo(form.tipoServicio) || necesitaDestinoGpsViejo(form.tipoServicio));
  const gpsAnteriorResumen = form.gpsAnteriorId ? dispositivosGps.find((d) => d.id === form.gpsAnteriorId) : null;
  const gpsNuevoResumen = form.gpsNuevoId ? dispositivosGps.find((d) => d.id === form.gpsNuevoId) : null;
  const mostrarGpsResumen = !mostrarGpsInteractivo && (gpsAnteriorResumen || gpsNuevoResumen);

  useEffect(() => {
    if (!open) return;

    if (mantenimiento) {
      setForm({
        vehiculoId: mantenimiento.vehiculoId,
        tipoServicio: mantenimiento.tipoServicio,
        tecnicoId: mantenimiento.tecnicoId ?? null,
        observaciones: mantenimiento.observaciones ?? "",
        estatus: mantenimiento.estatus,
        fechaProgramadaStr: mantenimiento.fechaProgramada ? mantenimiento.fechaProgramada.toDate().toISOString().slice(0, 10) : null,
        gpsAnteriorId: mantenimiento.gpsAnteriorId ?? null,
        gpsNuevoId: mantenimiento.gpsNuevoId ?? null,
      });
    } else {
      setForm(vacio(firebaseUser?.uid ?? null));
    }

    setMantenimientoCreadoId(null);
    setGpsNuevoSeleccionado("");
    setDestinoGpsViejo("EN_STOCK");
  }, [open, mantenimiento, firebaseUser]);

  useEffect(() => {
    if (!open) return;
    setCargandoAuxiliares(true);
    Promise.all([listarStaffActivo(), listarGpsEnStock()])
      .then(([staff, stock]) => {
        setTecnicos(staff);
        setGpsEnStock(stock);
      })
      .catch((error) => {
        console.error(error);
        toast.error("No se pudieron cargar técnicos/inventario disponible.");
      })
      .finally(() => setCargandoAuxiliares(false));
  }, [open]);

  function update<K extends keyof MantenimientoFormData>(key: K, value: MantenimientoFormData[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function validar(): string | null {
    if (!form.vehiculoId) return "Selecciona el vehículo.";
    if (transicionACompletado) {
      if (necesitaDestinoGpsViejo(form.tipoServicio) && !vehiculoSeleccionado?.gpsId) {
        return "Este vehículo no tiene un GPS instalado actualmente — revisa el tipo de servicio.";
      }
      if (necesitaGpsNuevo(form.tipoServicio) && !gpsNuevoSeleccionado) {
        return "Selecciona el GPS que se instaló.";
      }
    }
    return null;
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
      let gpsAnteriorId = form.gpsAnteriorId ?? null;
      let gpsNuevoId = form.gpsNuevoId ?? null;

      if (transicionACompletado) {
        if (necesitaDestinoGpsViejo(form.tipoServicio) && vehiculoSeleccionado?.gpsId) {
          try {
            gpsAnteriorId = vehiculoSeleccionado.gpsId;
            await desinstalarGpsDeVehiculo(form.vehiculoId, {
              motivo: form.observaciones,
              tecnicoId: form.tecnicoId,
              destino: destinoGpsViejo,
            });
          } catch (err) {
            throw err instanceof Error ? err : new Error("No se pudo quitar el GPS anterior.");
          }
        }

        if (necesitaGpsNuevo(form.tipoServicio)) {
          try {
            await instalarGpsEnVehiculo(gpsNuevoSeleccionado, form.vehiculoId, form.tecnicoId);
            gpsNuevoId = gpsNuevoSeleccionado;
          } catch (err) {
            const detalle = err instanceof Error ? err.message : "error desconocido";
            throw new Error(
              necesitaDestinoGpsViejo(form.tipoServicio)
                ? `Se quitó el GPS anterior, pero no se pudo instalar el nuevo (${detalle}). El vehículo quedó sin GPS — instala uno desde Vehículos en cuanto tengas otro disponible.`
                : `No se pudo instalar el GPS (${detalle}).`,
            );
          }
        }
      }

      const datosFinal: MantenimientoFormData = {
        ...form,
        observaciones: form.observaciones?.trim() || undefined,
        gpsAnteriorId,
        gpsNuevoId,
      };
      setForm(datosFinal);

      if (esEdicion && mantenimiento) {
        await actualizarMantenimiento(mantenimiento.id, datosFinal, transicionACompletado);
        toast.success("Mantenimiento actualizado.");
        onOpenChange(false);
      } else {
        const nuevoId = await crearMantenimiento(datosFinal);
        toast.success("Mantenimiento creado.");
        // No cerramos el diálogo: se queda abierto para mostrar la sección de Evidencias.
        setMantenimientoCreadoId(nuevoId);
      }
      onSaved?.();
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : "No se pudo guardar el mantenimiento.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>{esEdicion ? "Editar mantenimiento" : mantenimientoCreadoId ? "Mantenimiento creado" : "Nuevo mantenimiento"}</DialogTitle>
            <DialogDescription>
              {esEdicion
                ? "Actualiza los datos del mantenimiento."
                : mantenimientoCreadoId
                  ? "Agrega fotos del trabajo si las necesitas, y cierra cuando termines."
                  : "Registra una orden de servicio para un vehículo."}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-4">
            <fieldset disabled={!!mantenimientoCreadoId} className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="vehiculoId">Vehículo *</Label>
                <Select value={form.vehiculoId} onValueChange={(v) => update("vehiculoId", v)}>
                  <SelectTrigger id="vehiculoId">
                    <SelectValue placeholder="Selecciona un vehículo" />
                  </SelectTrigger>
                  <SelectContent>
                    {vehiculos.map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        {v.placas} — {v.marca} {v.modelo}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {vehiculos.length === 0 && <p className="text-xs text-warning-foreground">No hay vehículos disponibles.</p>}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="tipoServicio">Tipo de servicio</Label>
                <Select value={form.tipoServicio} onValueChange={(v) => update("tipoServicio", v as TipoServicioMantenimiento)}>
                  <SelectTrigger id="tipoServicio">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TIPOS_SERVICIO.map((t) => (
                      <SelectItem key={t} value={t}>
                        {TIPO_SERVICIO_MANTENIMIENTO_LABELS[t]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="estatus">Estatus</Label>
                <Select value={form.estatus} onValueChange={(v) => update("estatus", v as EstatusMantenimiento)}>
                  <SelectTrigger id="estatus">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ESTATUS_LIST.map((e) => (
                      <SelectItem key={e} value={e}>
                        {ESTATUS_MANTENIMIENTO_LABELS[e]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="tecnicoId">Técnico asignado</Label>
                <Select value={form.tecnicoId ?? ""} onValueChange={(v) => update("tecnicoId", v || null)}>
                  <SelectTrigger id="tecnicoId">
                    <SelectValue placeholder={cargandoAuxiliares ? "Cargando…" : "Sin asignar"} />
                  </SelectTrigger>
                  <SelectContent>
                    {tecnicos.map((t) => (
                      <SelectItem key={t.uid} value={t.uid}>
                        {t.nombre}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="fechaProgramada">Fecha programada</Label>
                <Input
                  id="fechaProgramada"
                  type="date"
                  value={form.fechaProgramadaStr ?? ""}
                  onChange={(e) => update("fechaProgramadaStr", e.target.value || null)}
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="observaciones">Observaciones</Label>
                <Textarea
                  id="observaciones"
                  value={form.observaciones}
                  onChange={(e) => update("observaciones", e.target.value)}
                  placeholder="Detalles del trabajo, motivo del servicio, etc."
                  rows={2}
                />
              </div>

              {mostrarGpsInteractivo && (
                <div className="space-y-3 rounded-md border bg-muted/20 p-3 sm:col-span-2">
                  <p className="text-xs font-medium text-muted-foreground">
                    Este tipo de servicio actualiza el GPS del vehículo al guardarse como Completado.
                  </p>

                  {necesitaDestinoGpsViejo(form.tipoServicio) && (
                    <div className="space-y-1.5">
                      <Label>GPS actualmente instalado</Label>
                      <p className="text-sm">
                        {gpsInstaladoActual ? `IMEI ${gpsInstaladoActual.imei} — ${gpsInstaladoActual.marcaModelo}` : "Este vehículo no tiene GPS instalado."}
                      </p>
                      {gpsInstaladoActual && (
                        <>
                          <Label htmlFor="destinoGpsViejo">¿A dónde va este GPS?</Label>
                          <Select value={destinoGpsViejo} onValueChange={(v) => setDestinoGpsViejo(v as "EN_STOCK" | "EN_REPARACION")}>
                            <SelectTrigger id="destinoGpsViejo">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="EN_STOCK">Regresa a stock (sigue sirviendo)</SelectItem>
                              <SelectItem value="EN_REPARACION">Necesita reparación</SelectItem>
                            </SelectContent>
                          </Select>
                        </>
                      )}
                    </div>
                  )}

                  {necesitaGpsNuevo(form.tipoServicio) && (
                    <div className="space-y-1.5">
                      <Label htmlFor="gpsNuevo">GPS que se instaló *</Label>
                      <Select value={gpsNuevoSeleccionado} onValueChange={setGpsNuevoSeleccionado}>
                        <SelectTrigger id="gpsNuevo">
                          <SelectValue placeholder={cargandoAuxiliares ? "Cargando…" : "Selecciona un GPS en stock"} />
                        </SelectTrigger>
                        <SelectContent>
                          {gpsEnStock.map((d) => (
                            <SelectItem key={d.id} value={d.id}>
                              IMEI {d.imei} — {d.marcaModelo}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {gpsEnStock.length === 0 && !cargandoAuxiliares && (
                        <p className="text-xs text-warning-foreground">No hay GPS en stock. Da de alta inventario primero.</p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {mostrarGpsResumen && (
                <div className="space-y-1 rounded-md border bg-muted/20 p-3 text-sm sm:col-span-2">
                  {gpsAnteriorResumen && <p>GPS anterior: IMEI {gpsAnteriorResumen.imei}</p>}
                  {gpsNuevoResumen && <p>GPS instalado: IMEI {gpsNuevoResumen.imei}</p>}
                </div>
              )}
            </fieldset>

            {mantenimientoIdEfectivo && (
              <EvidenciasSection
                parentCollection={COLLECTIONS.MANTENIMIENTOS}
                parentId={mantenimientoIdEfectivo}
                grupos={GRUPOS_EVIDENCIAS_MANTENIMIENTO}
              />
            )}
          </div>

          <DialogFooter>
            {mantenimientoCreadoId ? (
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
                  {esEdicion ? "Guardar cambios" : "Crear mantenimiento"}
                </Button>
              </>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
