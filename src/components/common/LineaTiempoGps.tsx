import { AlertTriangle } from "lucide-react";
import type { ReactNode } from "react";

import { CargandoKotan } from "@/components/common/CargandoKotan";
import { cn } from "@/lib/utils";
import type { DispositivoGps, HistorialGpsTraspaso, TipoEventoGPS, Usuario, Vehiculo } from "@/types";
import { formatFechaHora } from "@/utils/format";
import { describirEvento, motivoLegible } from "@/utils/historialGps";

/** El color del punto distingue el tipo de movimiento; el texto lo dice con palabras. */
const PUNTO: Partial<Record<TipoEventoGPS, string>> = {
  CAMBIO_GPS_DESMONTE: "border-amber-600",
  TRASPASO_VEHICULO: "border-sky-600",
  BAJA: "border-destructive",
};

interface LineaTiempoGpsProps {
  eventos: HistorialGpsTraspaso[];
  cargando: boolean;
  /** La consulta falló: se dice. «No hay movimientos» sería afirmar algo que no se sabe. */
  fallo?: boolean;
  vehiculosPorId: Map<string, Vehiculo>;
  usuariosPorId: Map<string, Usuario>;
  dispositivosPorId?: Map<string, DispositivoGps>;
  /** Contar la historia desde esta unidad («su GPS se pasó a…») y no desde el equipo. */
  unidadId?: string;
  /** Qué decir cuando no hay ni un movimiento. */
  vacio: ReactNode;
}

/**
 * La bitácora de un GPS pintada como línea de tiempo: en qué carros ha estado, cuándo y quién lo
 * hizo. NO es el recorrido en el mapa —KOTAN Fleet no recibe posiciones, ver `types/gps.ts`—.
 *
 * Solo pinta: quien la usa decide de dónde salen los eventos. Así sirve igual para el historial de
 * un equipo (Inventario) que para el de una unidad (expediente del cliente).
 */
export function LineaTiempoGps({
  eventos,
  cargando,
  fallo,
  vehiculosPorId,
  usuariosPorId,
  dispositivosPorId,
  unidadId,
  vacio,
}: LineaTiempoGpsProps) {
  if (fallo) {
    return (
      <p role="alert" className="flex items-start gap-2 py-3 text-xs text-destructive">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        No se pudo cargar el historial. Revisa tu internet y vuelve a abrirlo.
      </p>
    );
  }
  if (cargando) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-8 text-muted-foreground">
        <CargandoKotan />
        <p className="text-sm">Cargando historial…</p>
      </div>
    );
  }
  if (eventos.length === 0) return <div className="py-3 text-xs leading-relaxed text-muted-foreground">{vacio}</div>;

  return (
    <ol className="ml-1.5 space-y-3.5 border-l-2 border-border pl-4" data-linea-tiempo="">
      {eventos.map((ev) => {
        const unidad = ev.vehiculoNuevoId && ev.vehiculoNuevoId !== unidadId ? vehiculosPorId.get(ev.vehiculoNuevoId) : null;
        const quien = ev.tecnicoId ? usuariosPorId.get(ev.tecnicoId)?.nombre : null;
        return (
          <li key={ev.id} className="relative">
            <span
              aria-hidden
              className={cn("absolute -left-[23px] top-1 h-3 w-3 rounded-full border-2 bg-background", PUNTO[ev.tipoEvento] ?? "border-primary")}
            />
            <p className="text-[13px] font-semibold leading-snug text-foreground">
              {describirEvento(ev, { vehiculosPorId, dispositivosPorId, unidadId })}
              {unidad && (
                <span className="font-normal text-muted-foreground">
                  {" "}
                  · {unidad.marca} {unidad.modelo}
                </span>
              )}
            </p>
            <p className="text-xs text-muted-foreground">
              {formatFechaHora(ev.fechaEvento)}
              {quien && ` · ${quien}`}
            </p>
            {ev.motivo && <p className="text-xs italic text-muted-foreground">«{motivoLegible(ev.motivo)}»</p>}
          </li>
        );
      })}
    </ol>
  );
}
