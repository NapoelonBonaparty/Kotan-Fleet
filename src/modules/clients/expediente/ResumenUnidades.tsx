import type { ReactNode } from "react";

import { cn } from "@/lib/utils";
import { formatMoneda } from "@/utils/format";
import { DIAS_SIN_REPORTAR, ultimoReporte } from "@/utils/monitoreo";
import type { DatosExpediente } from "./useExpedienteCliente";

function Dato({ titulo, valor, detalle, alerta }: { titulo: string; valor: ReactNode; detalle: string; alerta?: boolean }) {
  return (
    <div className="rounded-xl border bg-card px-3 py-2.5 shadow-sm sm:px-4">
      <p className={cn("text-[11px] font-bold uppercase tracking-wide text-muted-foreground", alerta && "text-destructive")}>{titulo}</p>
      <p className={cn("mt-0.5 text-xl font-extrabold leading-tight sm:text-2xl", alerta && "text-destructive")}>{valor}</p>
      <p className="text-[11px] leading-snug text-muted-foreground sm:text-xs">{detalle}</p>
    </div>
  );
}

/** Los cuatro números que contestan «¿cómo está este cliente?» antes de ver la lista. */
export function ResumenUnidades({ datos: { cargando, unidades, ahora } }: { datos: DatosExpediente }) {
  const total = unidades.length;
  const cuantas = (estatus: string) => unidades.filter((u) => u.vehiculo.estatus === estatus).length;
  const estatus = [
    [cuantas("Activo"), "activa", "activas"],
    [cuantas("En Taller"), "en taller", "en taller"],
    [cuantas("Inactivo"), "de baja", "de baja"],
  ] as const;

  const sinGps = unidades.filter((u) => !u.gps);
  const todasEnTaller = sinGps.length > 0 && sinGps.every((u) => u.vehiculo.estatus === "En Taller");

  // A una unidad dada de baja no se le espera reporte (mismo criterio que el reporte de monitoreo).
  const reportes = unidades.flatMap((u) => (u.gps && u.vehiculo.estatus !== "Inactivo" ? [ultimoReporte(u.gps, ahora)] : []));
  const atrasadas = reportes.filter((r) => r.tono === "mal").length;
  const sinRevisar = reportes.filter((r) => r.dias === null).length;

  const conCuota = unidades.filter((u) => u.cuenta.facturable);
  const cuotaTotal = conCuota.reduce((suma, u) => suma + u.cuenta.cuotaMensual, 0);

  const o = (valor: ReactNode) => (cargando ? "—" : valor);
  const d = (texto: string) => (cargando ? "Cargando…" : texto);

  return (
    <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4" data-resumen-unidades="">
      <Dato
        titulo="Unidades"
        valor={o(total)}
        detalle={d(estatus.filter(([n]) => n > 0).map(([n, una, varias]) => `${n} ${n === 1 ? una : varias}`).join(" · ") || "Sin unidades todavía")}
      />
      <Dato
        titulo="Con GPS"
        valor={o(
          <>
            {total - sinGps.length} <span className="text-xs font-semibold text-muted-foreground">de {total}</span>
          </>,
        )}
        detalle={d(total === 0 ? "—" : sinGps.length === 0 ? "Todas con equipo" : `${sinGps.length} sin equipo${todasEnTaller ? " (en taller)" : ""}`)}
      />
      <Dato
        titulo={`Sin reportar +${DIAS_SIN_REPORTAR} días`}
        valor={o(atrasadas)}
        alerta={atrasadas > 0}
        detalle={d(reportes.length === 0 ? "—" : sinRevisar > 0 ? `${sinRevisar} sin revisar` : "Todas revisadas")}
      />
      <Dato
        titulo="Cuota mensual"
        valor={o(cuotaTotal > 0 ? formatMoneda(cuotaTotal) : "—")}
        detalle={d(conCuota.length > 0 ? `${conCuota.length} ${conCuota.length === 1 ? "unidad" : "unidades"} con cuota` : "Sin cuota configurada")}
      />
    </div>
  );
}
