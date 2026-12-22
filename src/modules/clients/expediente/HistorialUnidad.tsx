import { ArrowLeftRight, CheckCircle2, Loader2, Pencil, Radio } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { LineaTiempoGps } from "@/components/common/LineaTiempoGps";
import { Button } from "@/components/ui/button";
import { useMarcarReporte } from "@/hooks/useMarcarReporte";
import { subscribeHistorialGps } from "@/services/gpsService";
import { subscribeHistorialDeVehiculo } from "@/services/historialGpsService";
import { subscribeUsuarios } from "@/services/usuarioService";
import type { DispositivoGps, HistorialGpsTraspaso, Usuario, Vehiculo } from "@/types";
import { formatFecha } from "@/utils/format";
import type { UnidadExpediente } from "./useExpedienteCliente";

interface HistorialUnidadProps {
  id: string;
  unidad: UnidadExpediente;
  vehiculosPorId: Map<string, Vehiculo>;
  dispositivosPorId: Map<string, DispositivoGps>;
  onCambiarGps?: (vehiculo: Vehiculo) => void;
  onEditar?: (vehiculo: Vehiculo) => void;
}

/**
 * En qué carros ha estado el GPS que trae la unidad; si hoy no trae, qué equipos ha tenido ella.
 * Se suscribe solo mientras está abierto: son unos cuantos documentos, no la bitácora completa.
 */
export function HistorialUnidad({ id, unidad: { vehiculo, gps }, vehiculosPorId, dispositivosPorId, onCambiarGps, onEditar }: HistorialUnidadProps) {
  // La fuente va dentro del resultado: al quitarle el GPS a la unidad se cambia de consulta, y así
  // lo del equipo anterior no se alcanza a pintar como si fuera de la nueva.
  const fuente = gps ? `gps:${gps.id}` : `unidad:${vehiculo.id}`;
  const [resultado, setResultado] = useState<{ fuente: string; eventos: HistorialGpsTraspaso[]; fallo: boolean } | null>(null);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const usuariosPorId = useMemo(() => new Map(usuarios.map((u) => [u.uid, u])), [usuarios]);
  const { marcandoId, marcarReporte } = useMarcarReporte();

  const gpsId = gps?.id;
  useEffect(() => {
    const alLlegar = (eventos: HistorialGpsTraspaso[]) => setResultado({ fuente, eventos, fallo: false });
    const alFallar = (error: unknown) => {
      console.error(error);
      setResultado({ fuente, eventos: [], fallo: true });
    };
    return gpsId ? subscribeHistorialGps(gpsId, alLlegar, alFallar) : subscribeHistorialDeVehiculo(vehiculo.id, alLlegar, alFallar);
  }, [fuente, gpsId, vehiculo.id]);

  useEffect(() => subscribeUsuarios(setUsuarios, console.error), []);

  const vigente = resultado?.fuente === fuente ? resultado : null;

  // Abierto desde el último renglón visible, el historial quedaba completo debajo del borde: se trae a
  // la vista cuando ya tiene su tamaño final, y una sola vez.
  const caja = useRef<HTMLDivElement>(null);
  const yaCargo = !!resultado;
  useEffect(() => {
    if (yaCargo) caja.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [yaCargo]);

  return (
    <div ref={caja} id={id} className="grid gap-4 lg:grid-cols-[1fr_minmax(260px,340px)]" data-historial-unidad={vehiculo.id}>
      <div>
        <h3 className="mb-2.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
          {gps ? "En qué carros ha estado este GPS" : "GPS que ha traído esta unidad"}
        </h3>
        <LineaTiempoGps
          eventos={vigente?.eventos ?? []}
          cargando={!vigente}
          fallo={vigente?.fallo}
          vehiculosPorId={vehiculosPorId}
          usuariosPorId={usuariosPorId}
          dispositivosPorId={dispositivosPorId}
          unidadId={gps ? undefined : vehiculo.id}
          vacio={
            gps ? (
              <>
                Este equipo no tiene movimientos anotados: entró por alta masiva o antes de que existiera la bitácora.
                {gps.fechaInstalacion && ` Está instalado aquí desde el ${formatFecha(gps.fechaInstalacion)}.`}
              </>
            ) : (
              "No hay ningún GPS anotado en la bitácora para esta unidad."
            )
          }
        />
      </div>

      <div className="h-fit space-y-3 rounded-xl border bg-card p-3">
        <h3 className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Acciones de la unidad</h3>
        <div className="flex flex-wrap gap-2">
          {onCambiarGps && (
            <Button type="button" size="sm" variant="outline" className="h-10 lg:h-8" onClick={() => onCambiarGps(vehiculo)}>
              {gps ? <ArrowLeftRight /> : <Radio />}
              {gps ? "Cambiar GPS" : "Asignar GPS"}
            </Button>
          )}
          {gps?.estatus === "INSTALADO" && (
            <Button type="button" size="sm" variant="outline" className="h-10 lg:h-8" disabled={marcandoId === gps.id} onClick={() => void marcarReporte(gps)}>
              {marcandoId === gps.id ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
              Reportó hoy
            </Button>
          )}
          {onEditar && (
            <Button type="button" size="sm" variant="outline" className="h-10 lg:h-8" onClick={() => onEditar(vehiculo)}>
              <Pencil />
              Editar unidad
            </Button>
          )}
        </div>
        <p className="text-[11px] leading-snug text-muted-foreground">
          Muestra en qué carros ha estado el equipo, cuándo y quién lo hizo. No es el recorrido en el mapa: eso vive en la plataforma de rastreo.
        </p>
      </div>
    </div>
  );
}
