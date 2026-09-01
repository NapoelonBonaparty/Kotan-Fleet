import { useEffect, useState } from "react";
import { ArrowRightLeft, CheckCircle2, History, Radio, Trash2, Wrench } from "lucide-react";

import { CargandoKotan } from "@/components/common/CargandoKotan";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { subscribeHistorialGps } from "@/services/gpsService";
import { subscribeVehiculos } from "@/services/vehiculoService";
import { subscribeUsuarios } from "@/services/usuarioService";
import { formatFechaHora } from "@/utils/format";
import { TIPO_EVENTO_GPS_LABELS, type DispositivoGps, type HistorialGpsTraspaso, type TipoEventoGPS, type Usuario, type Vehiculo } from "@/types";

interface GpsHistoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  gps: DispositivoGps | null;
}

const EVENTO_CONFIG: Record<TipoEventoGPS, { icon: React.ComponentType<{ className?: string }>; variant: "success" | "secondary" | "warning" | "destructive" | "default" }> = {
  ALTA_INVENTARIO: { icon: CheckCircle2, variant: "success" },
  INSTALACION: { icon: Radio, variant: "default" },
  CAMBIO_GPS_DESMONTE: { icon: Wrench, variant: "warning" },
  TRASPASO_VEHICULO: { icon: ArrowRightLeft, variant: "secondary" },
  BAJA: { icon: Trash2, variant: "destructive" },
};

export function GpsHistoryDialog({ open, onOpenChange, gps }: GpsHistoryDialogProps) {
  const [historial, setHistorial] = useState<HistorialGpsTraspaso[]>([]);
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    if (!open || !gps) return;
    setCargando(true);

    const unsubHistorial = subscribeHistorialGps(
      gps.id,
      (data) => {
        setHistorial(data);
        setCargando(false);
      },
      (error) => {
        console.error(error);
        setCargando(false);
      }
    );

    const unsubVehiculos = subscribeVehiculos(setVehiculos, console.error);
    const unsubUsuarios = subscribeUsuarios(setUsuarios, console.error);

    return () => {
      unsubHistorial();
      unsubVehiculos();
      unsubUsuarios();
    };
  }, [open, gps]);

  if (!gps) return null;

  const vehiculosPorId = new Map(vehiculos.map((v) => [v.id, v]));
  const usuariosPorId = new Map(usuarios.map((u) => [u.uid, u]));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <History className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle>Historial de Movimientos</DialogTitle>
              <DialogDescription>
                Bitácora de eventos del GPS <span className="font-mono font-semibold text-foreground">{gps.imei}</span> ({gps.marcaModelo}).
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="max-h-[380px] overflow-y-auto pr-1">
          {cargando ? (
            <div className="flex flex-col items-center justify-center py-12 text-muted-foreground gap-2">
              <CargandoKotan />
              <p className="text-sm">Cargando bitácora del equipo...</p>
            </div>
          ) : historial.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              No hay movimientos registrados para este dispositivo GPS.
            </div>
          ) : (
            <div className="relative border-l-2 border-muted ml-4 pl-4 space-y-6 my-2">
              {historial.map((ev) => {
                const config = EVENTO_CONFIG[ev.tipoEvento] ?? { icon: Radio, variant: "secondary" };
                const IconComponent = config.icon;
                const vehiculoNuevo = ev.vehiculoNuevoId ? vehiculosPorId.get(ev.vehiculoNuevoId) : null;
                const vehiculoAnterior = ev.vehiculoAnteriorId ? vehiculosPorId.get(ev.vehiculoAnteriorId) : null;
                const tecnico = ev.tecnicoId ? usuariosPorId.get(ev.tecnicoId) : null;

                return (
                  <div key={ev.id} className="relative group">
                    <div className="absolute -left-[25px] top-0 flex h-5 w-5 items-center justify-center rounded-full bg-background border ring-2 ring-primary/20">
                      <IconComponent className="h-3 w-3 text-primary" />
                    </div>
                    <div className="rounded-lg border bg-card/60 p-3 space-y-1.5 shadow-sm">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant={config.variant} className="text-xs">
                          {TIPO_EVENTO_GPS_LABELS[ev.tipoEvento] ?? ev.tipoEvento}
                        </Badge>
                        <span className="text-xs text-muted-foreground">{formatFechaHora(ev.fechaEvento)}</span>
                      </div>

                      {vehiculoNuevo && (
                        <p className="text-xs text-foreground">
                          <span className="font-semibold">Vehículo asignado:</span>{" "}
                          <span className="font-mono bg-muted px-1 py-0.5 rounded text-[11px] font-bold">
                            {vehiculoNuevo.placas}
                          </span>{" "}
                          ({vehiculoNuevo.marca} {vehiculoNuevo.modelo})
                        </p>
                      )}

                      {vehiculoAnterior && !vehiculoNuevo && (
                        <p className="text-xs text-foreground">
                          <span className="font-semibold">Desmontado de:</span>{" "}
                          <span className="font-mono bg-muted px-1 py-0.5 rounded text-[11px]">
                            {vehiculoAnterior.placas}
                          </span>
                        </p>
                      )}

                      {ev.motivo && (
                        <p className="text-xs text-muted-foreground italic">
                          "{ev.motivo}"
                        </p>
                      )}

                      {tecnico && (
                        <p className="text-[11px] text-muted-foreground pt-1 border-t border-border/40">
                          Registrado por: <span className="font-medium text-foreground">{tecnico.nombre}</span>
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cerrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
