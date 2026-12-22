import type { DispositivoGps } from "@/types";
import { cn } from "@/lib/utils";
import { formatFecha } from "@/utils/format";
import { ultimoReporte } from "@/utils/monitoreo";

const TONO = {
  bien: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
  mal: "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300",
  pendiente: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
} as const;

/** Cuándo se revisó por última vez que el equipo reporta. Lo captura una persona, no la plataforma. */
export function EtiquetaUltimoReporte({ gps, ahora, className }: { gps: DispositivoGps; ahora: number; className?: string }) {
  const { texto, tono } = ultimoReporte(gps, ahora);
  return (
    <span
      title={gps.ultimaComunicacion ? `Alguien marcó «Reportó hoy» el ${formatFecha(gps.ultimaComunicacion)}` : "Nadie ha marcado que reportó"}
      className={cn("inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold", TONO[tono], className)}
    >
      {texto}
    </span>
  );
}
