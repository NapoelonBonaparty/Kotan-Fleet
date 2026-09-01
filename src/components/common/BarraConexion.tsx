import { CloudOff, RefreshCw, ShieldCheck } from "lucide-react";

import { useEstadoConexion } from "@/hooks/useEstadoConexion";
import { cn } from "@/lib/utils";

/**
 * La barra que le dice al instalador dónde está su trabajo (paso 49).
 *
 * Tiene tres estados y cada uno responde a una pregunta distinta que la persona SÍ se hace en
 * campo:
 *
 *  - Sin señal, con cosas guardadas → «¿se perdió?» → no: está en el teléfono y sube solo.
 *  - Con señal, subiendo           → «¿ya subió?»   → todavía no, va en camino.
 *  - Con señal, sin pendientes     → nada que decir → la barra desaparece.
 *
 * Esa última es la regla importante: cuando todo está bien no se muestra nada. Una barra
 * permanente de «conectado» se vuelve parte del decorado y deja de leerse justo el día que
 * cambia a rojo.
 */
export function BarraConexion({ className }: { className?: string }) {
  const { enLinea, pendientes, sincronizando } = useEstadoConexion();

  if (enLinea && pendientes === 0) return null;

  const sinSenal = !enLinea;
  return (
    <div
      role="status"
      data-barra-conexion={sinSenal ? "sin-senal" : "subiendo"}
      className={cn(
        "flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs",
        sinSenal
          ? "border-warning/40 bg-warning/10 text-warning"
          : "border-primary/30 bg-primary/5 text-primary",
        className,
      )}
    >
      {sinSenal ? (
        <CloudOff className="h-4 w-4 shrink-0" />
      ) : (
        <RefreshCw className="h-4 w-4 shrink-0 animate-spin" style={{ animationDuration: "1.4s" }} />
      )}
      <div className="min-w-0 flex-1 leading-snug">
        {sinSenal ? (
          <>
            <p className="font-semibold">Sin señal — sigue trabajando</p>
            <p className="text-[11px] opacity-90">
              {pendientes > 0
                ? `${pendientes} ${pendientes === 1 ? "registro guardado" : "registros guardados"} en el teléfono. Se suben solos cuando vuelva el internet.`
                : "Todo lo que captures se guarda en el teléfono y se sube solo al volver el internet."}
            </p>
          </>
        ) : (
          <>
            <p className="font-semibold">Subiendo tu trabajo…</p>
            <p className="text-[11px] opacity-90">
              {pendientes} {pendientes === 1 ? "registro" : "registros"} en camino al servidor. Puedes seguir usando la app.
            </p>
          </>
        )}
      </div>
      {sincronizando && <ShieldCheck className="h-4 w-4 shrink-0 opacity-60" aria-hidden="true" />}
    </div>
  );
}
