import { useEffect, useState, type FormEvent } from "react";
import { ArrowRightLeft, Loader2, Satellite, Unlink } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import {
  CabeceraDialogo,
  CampoFormulario,
  PieFormulario,
  SeccionFormulario,
  SELECT_CLS,
} from "@/components/common/Formulario";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/context/AuthContext";
import { desinstalarGpsDeVehiculo, instalarGpsEnVehiculo, listarGpsEnStock, traspasarGpsAVehiculo } from "@/services/gpsService";
import type { DispositivoGps, Vehiculo } from "@/types";

interface GpsAssignDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vehiculo: Vehiculo | null;
  /** El dispositivo actualmente instalado en "vehiculo", si tiene uno. */
  gpsInstalado: DispositivoGps | null;
  /** Vehículos a los que se podría mover este GPS: los que hoy no tienen ninguno. La lista la
   *  arma quien abre el diálogo, que es el que ya tiene los datos cargados. */
  vehiculosDestino?: { id: string; etiqueta: string }[];
  onChanged?: () => void;
}

export function GpsAssignDialog({ open, onOpenChange, vehiculo, gpsInstalado, vehiculosDestino = [], onChanged }: GpsAssignDialogProps) {
  const { firebaseUser } = useAuth();
  const [enStock, setEnStock] = useState<DispositivoGps[]>([]);
  const [seleccionado, setSeleccionado] = useState<string>("");
  const [cargando, setCargando] = useState(false);
  const [procesando, setProcesando] = useState(false);

  useEffect(() => {
    if (!open || gpsInstalado) return;
    setCargando(true);
    listarGpsEnStock()
      .then((lista) => {
        setEnStock(lista);
        setSeleccionado(lista[0]?.id ?? "");
      })
      .catch((error) => {
        console.error(error);
        toast.error("No se pudo cargar el inventario en stock.");
      })
      .finally(() => setCargando(false));
  }, [open, gpsInstalado]);

  /** Quitar un GPS mueve inventario físico y deja un evento en la bitácora, que es inmutable: no
   *  hay forma de deshacerlo desde la interfaz. Por eso pregunta antes. */
  const [confirmarQuitar, setConfirmarQuitar] = useState(false);

  /** Traspaso directo a otro vehículo, sin pasar por stock. `traspasarGpsAVehiculo` existía en el
   *  servicio desde el paso 6 pero ninguna pantalla la llamaba: mover un equipo obligaba a
   *  desmontarlo y volverlo a instalar, dos tickets y dos eventos en la bitácora para un solo
   *  movimiento físico. */
  const [destino, setDestino] = useState("");
  const [confirmarTraspaso, setConfirmarTraspaso] = useState(false);


  async function handleTraspasar() {
    if (!gpsInstalado || !destino) return;
    setConfirmarTraspaso(false);
    setProcesando(true);
    try {
      await traspasarGpsAVehiculo(gpsInstalado.id, destino, { tecnicoId: firebaseUser?.uid });
      toast.success("GPS traspasado al otro vehículo.");
      onOpenChange(false);
      onChanged?.();
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : "No se pudo traspasar el GPS.");
    } finally {
      setProcesando(false);
    }
  }

  async function handleAsignar() {
    if (!vehiculo || !seleccionado) return;
    setProcesando(true);
    try {
      await instalarGpsEnVehiculo(seleccionado, vehiculo.id, firebaseUser?.uid);
      toast.success("GPS asignado al vehículo.");
      onOpenChange(false);
      onChanged?.();
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : "No se pudo asignar el GPS.");
    } finally {
      setProcesando(false);
    }
  }

  /** ENTER dentro del diálogo. Solo asigna: quitar un GPS es destructivo y sigue exigiendo el clic
   *  en su propio botón, que es el que abre la confirmación. */
  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (gpsInstalado || procesando || !seleccionado) return;
    void handleAsignar();
  }

  async function handleQuitar() {
    if (!vehiculo) return;
    setConfirmarQuitar(false);
    setProcesando(true);
    try {
      await desinstalarGpsDeVehiculo(vehiculo.id, { tecnicoId: firebaseUser?.uid });
      toast.success("GPS liberado y regresado a stock.");
      onOpenChange(false);
      onChanged?.();
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : "No se pudo quitar el GPS.");
    } finally {
      setProcesando(false);
    }
  }

  return (
    <>
    <Dialog
      open={open}
      onOpenChange={(abierto) => {
        // El destino elegido se limpia al cerrar, aquí y no en un efecto: es consecuencia directa
        // de la acción de cerrar, no un estado que haya que sincronizar con nada de fuera.
        if (!abierto) setDestino("");
        onOpenChange(abierto);
      }}
    >
      <DialogContent
        className="w-[96vw] max-h-[96vh] overflow-y-auto rounded-2xl border-slate-200/90 p-6 shadow-2xl dark:border-slate-800 sm:max-w-lg sm:rounded-3xl sm:p-7"
        onOpenAutoFocus={(evento) => {
          evento.preventDefault();
          document.getElementById(gpsInstalado ? "vehiculoDestino" : "gpsStock")?.focus();
        }}
      >
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <CabeceraDialogo
            icono={Satellite}
            titulo={gpsInstalado ? "GPS instalado" : "Asignar GPS"}
            descripcion={
              <>
                {vehiculo?.placas} — {vehiculo?.marca} {vehiculo?.modelo}
              </>
            }
          />

        {gpsInstalado ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-2xl border border-slate-200/90 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-900/30">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
                <Satellite className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="truncate font-mono text-sm font-semibold">IMEI {gpsInstalado.imei}</p>
                <p className="truncate text-xs text-muted-foreground">{gpsInstalado.marcaModelo}</p>
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Al quitarlo, el dispositivo regresa a stock y queda disponible para instalarse en otro vehículo.
            </p>

            {vehiculosDestino.length > 0 && (
              <SeccionFormulario
                titulo="O moverlo directo a otro vehículo"
                descripcion="Un solo movimiento: no pasa por stock y queda un solo evento en la bitácora. Solo aparecen los vehículos que hoy no tienen GPS."
              >
                <CampoFormulario etiqueta="Vehículo que lo recibe" htmlFor="vehiculoDestino">
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Select value={destino} onValueChange={setDestino}>
                      <SelectTrigger id="vehiculoDestino" className={`flex-1 ${SELECT_CLS}`}>
                        <SelectValue placeholder="Elige el vehículo que lo recibe" />
                      </SelectTrigger>
                      <SelectContent>
                        {vehiculosDestino.map((v) => (
                          <SelectItem key={v.id} value={v.id}>
                            {v.etiqueta}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setConfirmarTraspaso(true)}
                      disabled={!destino || procesando}
                      className="h-10 shrink-0 gap-2 rounded-xl px-4 text-xs font-semibold"
                    >
                      <ArrowRightLeft className="h-4 w-4" />
                      Traspasar
                    </Button>
                  </div>
                </CampoFormulario>
              </SeccionFormulario>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {cargando ? (
              <div className="flex justify-center py-6">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : enStock.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No hay dispositivos GPS en stock. Da de alta inventario en el módulo correspondiente.
              </p>
            ) : (
              <CampoFormulario
                etiqueta="GPS en stock"
                htmlFor="gpsStock"
                obligatorio
                ayuda="Solo se listan los equipos con estatus «En stock»."
              >
                <Select value={seleccionado} onValueChange={setSeleccionado}>
                  <SelectTrigger id="gpsStock" className={SELECT_CLS}>
                    <SelectValue placeholder="Selecciona un GPS en stock" />
                  </SelectTrigger>
                  <SelectContent>
                    {enStock.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        IMEI {d.imei} — {d.marcaModelo}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </CampoFormulario>
            )}
          </div>
        )}

          <PieFormulario>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={procesando}
              className="h-10 rounded-xl px-4 text-xs font-medium"
            >
              Cancelar
            </Button>
            {gpsInstalado ? (
              <Button
                type="button"
                variant="destructive"
                onClick={() => setConfirmarQuitar(true)}
                disabled={procesando}
                className="h-10 gap-2 rounded-xl px-5 text-xs font-semibold"
              >
                {procesando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Unlink className="h-4 w-4" />}
                Quitar GPS
              </Button>
            ) : (
              <Button
                type="submit"
                disabled={procesando || !seleccionado || enStock.length === 0}
                className="h-10 gap-2 rounded-xl px-5 text-xs font-semibold"
              >
                {procesando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Satellite className="h-4 w-4" />}
                Asignar
              </Button>
            )}
          </PieFormulario>
        </form>
      </DialogContent>
    </Dialog>

      <ConfirmDialog
        open={confirmarQuitar}
        onOpenChange={setConfirmarQuitar}
        peligro
        titulo="Quitar el GPS del vehículo"
        descripcion={
          <>
            El dispositivo <span className="font-mono font-semibold">{gpsInstalado?.imei}</span> dejará de rastrear a{" "}
            <span className="font-semibold">{vehiculo?.placas}</span> y regresará a stock.
          </>
        }
        aviso="Queda registrado en la bitácora de equipos, que no se puede editar ni borrar. Si fue por error, habrá que volver a instalarlo y quedarán los dos movimientos en el historial."
        textoConfirmar="Sí, quitar el GPS"
        textoCancelar="Cancelar"
        cargando={procesando}
        onConfirmar={handleQuitar}
      />

      <ConfirmDialog
        open={confirmarTraspaso}
        onOpenChange={setConfirmarTraspaso}
        titulo="Traspasar el GPS a otro vehículo"
        descripcion={
          <>
            El dispositivo <span className="font-mono font-semibold">{gpsInstalado?.imei}</span> dejará de rastrear a{" "}
            <span className="font-semibold">{vehiculo?.placas}</span> y pasará a{" "}
            <span className="font-semibold">{vehiculosDestino.find((v) => v.id === destino)?.etiqueta ?? "el otro vehículo"}</span>.
          </>
        }
        aviso="Queda registrado en la bitácora de equipos, que no se puede editar ni borrar."
        textoConfirmar="Sí, traspasarlo"
        textoCancelar="Cancelar"
        cargando={procesando}
        onConfirmar={handleTraspasar}
      />
    </>
  );
}
