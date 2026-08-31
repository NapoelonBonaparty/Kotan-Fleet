import { useEffect, useState, type FormEvent } from "react";
import { Loader2, Satellite, Unlink } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/context/AuthContext";
import { desinstalarGpsDeVehiculo, instalarGpsEnVehiculo, listarGpsEnStock } from "@/services/gpsService";
import type { DispositivoGps, Vehiculo } from "@/types";

interface GpsAssignDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vehiculo: Vehiculo | null;
  /** El dispositivo actualmente instalado en "vehiculo", si tiene uno. */
  gpsInstalado: DispositivoGps | null;
  onChanged?: () => void;
}

export function GpsAssignDialog({ open, onOpenChange, vehiculo, gpsInstalado, onChanged }: GpsAssignDialogProps) {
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
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <form onSubmit={handleSubmit} noValidate>
        <DialogHeader>
          <DialogTitle>{gpsInstalado ? "GPS instalado" : "Asignar GPS"}</DialogTitle>
          <DialogDescription>
            {vehiculo?.placas} — {vehiculo?.marca} {vehiculo?.modelo}
          </DialogDescription>
        </DialogHeader>

        {gpsInstalado ? (
          <div className="space-y-4 py-2">
            <div className="flex items-center gap-3 rounded-md border p-3">
              <Satellite className="h-5 w-5 text-primary" />
              <div>
                <p className="text-sm font-medium">IMEI {gpsInstalado.imei}</p>
                <p className="text-xs text-muted-foreground">{gpsInstalado.marcaModelo}</p>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Al quitarlo, el dispositivo regresa a stock y queda disponible para instalarse en otro vehículo.
            </p>
          </div>
        ) : (
          <div className="space-y-3 py-2">
            {cargando ? (
              <div className="flex justify-center py-6">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : enStock.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No hay dispositivos GPS en stock. Da de alta inventario en el módulo correspondiente.
              </p>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="gpsStock">GPS en stock</Label>
                <Select value={seleccionado} onValueChange={setSeleccionado}>
                  <SelectTrigger id="gpsStock">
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
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={procesando}>
            Cancelar
          </Button>
          {gpsInstalado ? (
            <Button type="button" variant="destructive" onClick={() => setConfirmarQuitar(true)} disabled={procesando}>
              {procesando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Unlink className="h-4 w-4" />}
              Quitar GPS
            </Button>
          ) : (
            <Button type="submit" disabled={procesando || !seleccionado || enStock.length === 0}>
              {procesando && <Loader2 className="h-4 w-4 animate-spin" />}
              Asignar
            </Button>
          )}
        </DialogFooter>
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
    </>
  );
}
