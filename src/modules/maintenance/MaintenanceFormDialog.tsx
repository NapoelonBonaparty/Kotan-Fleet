import { useEffect, useState, type FormEvent } from "react";
import { Calendar, ImagePlus, Loader2, Save, Wrench } from "lucide-react";
import { toast } from "sonner";

import { hoyISO } from "@/utils/format";

import { propsInvalido } from "@/components/common/CampoError";
import { ConfirmarDescarte } from "@/components/common/ConfirmarDescarte";
import {
  CabeceraDialogo,
  CampoFormulario,
  CAMPO_CLS,
  PieFormulario,
  SELECT_CLS,
} from "@/components/common/Formulario";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/AuthContext";
import { useCierreSeguro } from "@/hooks/useCierreSeguro";
import { useErroresCampo } from "@/hooks/useErroresCampo";
import { COLLECTIONS } from "@/lib/collections";
import { EvidenciasSection, type GrupoEvidencia } from "@/modules/clients/EvidenciasSection";
import { cambiarGpsDeVehiculo, desinstalarGpsDeVehiculo, instalarGpsEnVehiculo, listarGpsEnStock } from "@/services/gpsService";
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
  fechaProgramadaStr: hoyISO(),
  gpsAnteriorId: null,
  gpsNuevoId: null,
});

/** Los campos del mantenimiento que se pueden marcar en rojo. */
type CampoMantenimiento = "vehiculoId" | "tipoServicio" | "gpsNuevo";

/** Cómo se llama cada campo en el aviso, para poder nombrarlo en vez de decir «el marcado en rojo». */
const ETIQUETAS_CAMPO: Record<CampoMantenimiento, string> = {
  vehiculoId: "el vehículo",
  tipoServicio: "el tipo de servicio",
  gpsNuevo: "el GPS que se instaló",
};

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
  /** true en cuanto la persona toca cualquier campo. Es lo que decide si preguntar al salir. */
  const [tocado, setTocado] = useState(false);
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
    setTocado(false);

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

  const { errores, mostrar, limpiar, limpiarTodos } = useErroresCampo<CampoMantenimiento>();

  function update<K extends keyof MantenimientoFormData>(key: K, value: MantenimientoFormData[K]) {
    setTocado(true);
    limpiar(key as CampoMantenimiento);
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  /** Devuelve TODOS los problemas de una vez, no el primero. */
  function validar(): Partial<Record<CampoMantenimiento, string>> {
    const err: Partial<Record<CampoMantenimiento, string>> = {};
    if (!form.vehiculoId) err.vehiculoId = "Selecciona el vehículo.";
    if (transicionACompletado) {
      if (necesitaDestinoGpsViejo(form.tipoServicio) && !vehiculoSeleccionado?.gpsId) {
        err.tipoServicio = "Este vehículo no tiene un GPS instalado actualmente — revisa el tipo de servicio.";
      }
      if (necesitaGpsNuevo(form.tipoServicio) && !gpsNuevoSeleccionado) {
        err.gpsNuevo = "Selecciona el GPS que se instaló.";
      }
    }
    return err;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const err = validar();
    if (mostrar(err)) {
      const campos = Object.keys(err) as CampoMantenimiento[];
      toast.error(
        campos.length === 1 ? `Falta corregir: ${ETIQUETAS_CAMPO[campos[0]]}.` : `Faltan ${campos.length} campos por corregir.`,
      );
      return;
    }
    limpiarTodos();

    setGuardando(true);
    try {
      let gpsAnteriorId = form.gpsAnteriorId ?? null;
      let gpsNuevoId = form.gpsNuevoId ?? null;

      if (transicionACompletado) {
        const hayQueQuitar = necesitaDestinoGpsViejo(form.tipoServicio) && !!vehiculoSeleccionado?.gpsId;
        const hayQuePoner = necesitaGpsNuevo(form.tipoServicio);

        if (hayQueQuitar && hayQuePoner) {
          // CAMBIO DE GPS: una sola transacción. Antes eran dos llamadas seguidas y, si la segunda
          // fallaba, el vehículo se quedaba sin rastreo — el propio mensaje de error lo admitía.
          // Ahora o se hacen las dos cosas o no se hace ninguna.
          try {
            const { gpsAnteriorId: quitado } = await cambiarGpsDeVehiculo(form.vehiculoId, gpsNuevoSeleccionado, {
              motivo: form.observaciones,
              tecnicoId: form.tecnicoId,
              destinoGpsViejo,
            });
            gpsAnteriorId = quitado;
            gpsNuevoId = gpsNuevoSeleccionado;
          } catch (err) {
            const detalle = err instanceof Error ? err.message : "error desconocido";
            throw new Error(`No se pudo cambiar el GPS (${detalle}). El vehículo conserva el que ya tenía.`);
          }
        } else if (hayQueQuitar) {
          try {
            gpsAnteriorId = vehiculoSeleccionado!.gpsId!;
            await desinstalarGpsDeVehiculo(form.vehiculoId, {
              motivo: form.observaciones,
              tecnicoId: form.tecnicoId,
              destino: destinoGpsViejo,
            });
          } catch (err) {
            throw err instanceof Error ? err : new Error("No se pudo quitar el GPS anterior.");
          }
        } else if (hayQuePoner) {
          try {
            await instalarGpsEnVehiculo(gpsNuevoSeleccionado, form.vehiculoId, form.tecnicoId);
            gpsNuevoId = gpsNuevoSeleccionado;
          } catch (err) {
            const detalle = err instanceof Error ? err.message : "error desconocido";
            throw new Error(`No se pudo instalar el GPS (${detalle}).`);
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

  const guarda = useCierreSeguro(tocado && !guardando, onOpenChange);

  return (
    <Dialog open={open} onOpenChange={guarda.alCambiarApertura}>
      <DialogContent
        className="w-[96vw] max-h-[96vh] overflow-y-auto rounded-2xl border-slate-200/90 p-6 shadow-2xl dark:border-slate-800 sm:max-w-2xl sm:rounded-3xl sm:p-7"
        // Al abrir, el foco va al selector de vehículo, que es por donde empieza la orden.
        onOpenAutoFocus={(evento) => {
          evento.preventDefault();
          document.getElementById("vehiculoId")?.focus();
        }}
      >
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <CabeceraDialogo
            icono={Wrench}
            titulo={esEdicion ? "Editar mantenimiento" : mantenimientoCreadoId ? "Mantenimiento creado" : "Nuevo mantenimiento"}
            descripcion={
              esEdicion
                ? "Actualiza los datos del mantenimiento."
                : mantenimientoCreadoId
                  ? "Agrega fotos del trabajo si las necesitas, y cierra cuando termines."
                  : "Registra una orden de servicio para un vehículo."
            }
          />

          <div className="grid gap-4">
            <fieldset disabled={!!mantenimientoCreadoId} className="grid gap-4 sm:grid-cols-2">
              <CampoFormulario
                etiqueta="Vehículo"
                htmlFor="vehiculoId"
                obligatorio
                error={errores.vehiculoId}
                className="sm:col-span-2"
              >
                <Select value={form.vehiculoId} onValueChange={(v) => update("vehiculoId", v)}>
                  <SelectTrigger id="vehiculoId" {...propsInvalido("vehiculoId", errores.vehiculoId)}>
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
                {vehiculos.length === 0 && <p className="text-xs text-warning">No hay vehículos disponibles.</p>}
              </CampoFormulario>

              <CampoFormulario
                etiqueta="Tipo de servicio"
                htmlFor="tipoServicio"
                error={errores.tipoServicio}
              >
                <Select value={form.tipoServicio} onValueChange={(v) => update("tipoServicio", v as TipoServicioMantenimiento)}>
                  <SelectTrigger id="tipoServicio" {...propsInvalido("tipoServicio", errores.tipoServicio)}>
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
              </CampoFormulario>

              <CampoFormulario
                etiqueta="Estatus"
                htmlFor="estatus"
              >
                <Select value={form.estatus} onValueChange={(v) => update("estatus", v as EstatusMantenimiento)}>
                  <SelectTrigger id="estatus" className={SELECT_CLS}>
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
              </CampoFormulario>

              <CampoFormulario
                etiqueta="Técnico asignado"
                htmlFor="tecnicoId"
              >
                <Select value={form.tecnicoId ?? ""} onValueChange={(v) => update("tecnicoId", v || null)}>
                  <SelectTrigger id="tecnicoId" className={SELECT_CLS}>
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
              </CampoFormulario>

              <CampoFormulario
                etiqueta="Fecha programada"
                htmlFor="fechaProgramada"
                icono={Calendar}
              >
                <Input
                  id="fechaProgramada"
                  type="date"
                  value={form.fechaProgramadaStr ?? ""}
                  onChange={(e) => update("fechaProgramadaStr", e.target.value || null)}
                 className={CAMPO_CLS} />
              </CampoFormulario>

              <CampoFormulario
                etiqueta="Observaciones"
                htmlFor="observaciones"
                className="sm:col-span-2"
              >
                <Textarea
                  id="observaciones"
                  value={form.observaciones}
                  onChange={(e) => update("observaciones", e.target.value)}
                  placeholder="Detalles del trabajo, motivo del servicio, etc."
                  rows={2}
                 className={CAMPO_CLS} />
              </CampoFormulario>

              {mostrarGpsInteractivo && (
                <div className="space-y-3 rounded-md border bg-muted/20 p-3 sm:col-span-2">
                  <p className="text-xs font-medium text-muted-foreground">
                    Este tipo de servicio actualiza el GPS del vehículo al guardarse como Completado.
                  </p>

                  {necesitaDestinoGpsViejo(form.tipoServicio) && (
                    <div className="space-y-1.5">
                      <p className="text-sm font-medium leading-none">GPS actualmente instalado</p>
                      <p className="text-sm">
                        {gpsInstaladoActual ? `IMEI ${gpsInstaladoActual.imei} — ${gpsInstaladoActual.marcaModelo}` : "Este vehículo no tiene GPS instalado."}
                      </p>
                      {gpsInstaladoActual && (
                        <>
                          <Label htmlFor="destinoGpsViejo">¿A dónde va este GPS?</Label>
                          <Select value={destinoGpsViejo} onValueChange={(v) => setDestinoGpsViejo(v as "EN_STOCK" | "EN_REPARACION")}>
                            <SelectTrigger id="destinoGpsViejo" className={SELECT_CLS}>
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
                    <CampoFormulario
                      etiqueta="GPS que se instaló"
                      htmlFor="gpsNuevo"
                      obligatorio
                      error={errores.gpsNuevo}
                    >
                      <Select value={gpsNuevoSeleccionado} onValueChange={setGpsNuevoSeleccionado}>
                        <SelectTrigger id="gpsNuevo" {...propsInvalido("gpsNuevo", errores.gpsNuevo)}>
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
                        <p className="text-xs text-warning">No hay GPS en stock. Da de alta inventario primero.</p>
                      )}
                    </CampoFormulario>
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

          <PieFormulario>
            {mantenimientoCreadoId ? (
              <Button type="button" onClick={() => onOpenChange(false)} className="h-10 gap-2 rounded-xl px-5 text-xs font-semibold">
                Listo
              </Button>
            ) : (
              <>
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={guardando} className="h-10 rounded-xl px-4 text-xs font-medium">
                  Cancelar
                </Button>
                <Button type="submit" disabled={guardando} className="h-10 gap-2 rounded-xl px-5 text-xs font-semibold">
                  {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  {esEdicion ? "Guardar cambios" : "Crear mantenimiento"}
                </Button>
              </>
            )}
          </PieFormulario>
        </form>
      </DialogContent>

      <ConfirmarDescarte
        open={guarda.confirmandoDescarte}
        onOpenChange={guarda.setConfirmandoDescarte}
        onDescartar={guarda.descartar}
        que="la orden de servicio"
      />
    </Dialog>
  );
}
