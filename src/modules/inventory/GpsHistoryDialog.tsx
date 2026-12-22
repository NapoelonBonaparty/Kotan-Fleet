import { useEffect, useState } from "react";
import { History } from "lucide-react";

import { LineaTiempoGps } from "@/components/common/LineaTiempoGps";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { subscribeHistorialGps } from "@/services/gpsService";
import { subscribeVehiculos } from "@/services/vehiculoService";
import { subscribeUsuarios } from "@/services/usuarioService";
import type { DispositivoGps, HistorialGpsTraspaso, Usuario, Vehiculo } from "@/types";

interface GpsHistoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  gps: DispositivoGps | null;
}

export function GpsHistoryDialog({ open, onOpenChange, gps }: GpsHistoryDialogProps) {
  const [historial, setHistorial] = useState<HistorialGpsTraspaso[]>([]);
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [cargando, setCargando] = useState(true);
  const [fallo, setFallo] = useState(false);

  useEffect(() => {
    if (!open || !gps) return;
    setCargando(true);
    setFallo(false);

    const unsubHistorial = subscribeHistorialGps(
      gps.id,
      (data) => {
        setHistorial(data);
        setCargando(false);
      },
      (error) => {
        console.error(error);
        setFallo(true);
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
          <LineaTiempoGps
            eventos={historial}
            cargando={cargando}
            fallo={fallo}
            vehiculosPorId={vehiculosPorId}
            usuariosPorId={usuariosPorId}
            vacio="Este equipo no tiene movimientos anotados: se dio de alta antes de que existiera la bitácora."
          />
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
