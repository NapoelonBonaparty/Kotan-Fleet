import { History } from "lucide-react";
import { useEffect, useState } from "react";

import { LineaTiempoGps } from "@/components/common/LineaTiempoGps";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DondeEsta } from "@/modules/inventory/lista-gps/DondeEsta";
import type { InventarioGps } from "@/modules/inventory/useInventarioGps";
import { subscribeHistorialGps } from "@/services/gpsService";
import type { DispositivoGps, HistorialGpsTraspaso } from "@/types";
import { formatearTelefono, formatFecha } from "@/utils/format";

interface GpsHistoryDialogProps {
  /** De qué equipo, o `null` si está cerrado. */
  gps: DispositivoGps | null;
  datos: InventarioGps;
  onCerrar: () => void;
}

const TITULO = "text-[11px] font-bold uppercase tracking-wide text-muted-foreground";

/** En qué carros ha estado un GPS. No es el recorrido en el mapa: KOTAN Fleet no recibe posiciones. */
export function GpsHistoryDialog({ gps, datos, onCerrar }: GpsHistoryDialogProps) {
  // `key`: cambiar de equipo monta de nuevo, así nunca se ve la historia del anterior mientras carga.
  return gps && <Historial key={gps.id} gps={gps} datos={datos} onCerrar={onCerrar} />;
}

function Historial({ gps, datos, onCerrar }: { gps: DispositivoGps; datos: InventarioGps; onCerrar: () => void }) {
  const [eventos, setEventos] = useState<HistorialGpsTraspaso[] | null>(null);
  const [fallo, setFallo] = useState(false);

  useEffect(
    () =>
      subscribeHistorialGps(gps.id, setEventos, (error) => {
        console.error(error);
        setFallo(true);
      }),
    [gps.id],
  );

  const datosDelEquipo = [
    gps.simCardNumero && `Línea ${formatearTelefono(gps.simCardNumero)}${gps.simCarrier ? ` (${gps.simCarrier})` : ""}`,
    gps.numeroSerie && `Serie ${gps.numeroSerie}`,
    gps.fechaIngreso && `En inventario desde el ${formatFecha(gps.fechaIngreso)}`,
  ].filter(Boolean);

  return (
    <Dialog open onOpenChange={(abierto) => !abierto && onCerrar()}>
      <DialogContent className="max-h-pantalla max-w-xl overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2.5 text-left">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <History className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle>Historial del GPS</DialogTitle>
              <DialogDescription>
                <span className="font-mono font-semibold text-foreground">{gps.imei}</span> · {gps.marcaModelo}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <section className="space-y-2 rounded-xl border p-3">
          <h3 className={TITULO}>Dónde está hoy</h3>
          <DondeEsta gps={gps} datos={datos} />
          {datosDelEquipo.length > 0 && <p className="text-[11px] text-muted-foreground">{datosDelEquipo.join(" · ")}</p>}
        </section>

        <section className="space-y-2.5">
          <h3 className={TITULO}>En qué carros ha estado</h3>
          <LineaTiempoGps
            eventos={eventos ?? []}
            cargando={!eventos}
            fallo={fallo}
            vehiculosPorId={datos.vehiculosPorId}
            usuariosPorId={datos.usuariosPorId}
            vacio={
              <>
                Este equipo no tiene movimientos anotados: entró por alta masiva o antes de que existiera la bitácora.
                {gps.vehiculoId && gps.fechaInstalacion && ` Está instalado donde se ve arriba desde el ${formatFecha(gps.fechaInstalacion)}.`}
              </>
            }
          />
          <p className="text-[11px] text-muted-foreground">No es el recorrido en el mapa: eso vive en la plataforma de rastreo.</p>
        </section>
      </DialogContent>
    </Dialog>
  );
}
