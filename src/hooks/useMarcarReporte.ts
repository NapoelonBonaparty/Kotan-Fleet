import { useState } from "react";
import { toast } from "sonner";

import { marcarQueReporto } from "@/services/gpsService";
import type { DispositivoGps } from "@/types";
import { mensajeErrorFirestore } from "@/utils/erroresFirestore";

/** «Reportó hoy»: alguien revisó la plataforma de rastreo y deja constancia (paso 59). */
export function useMarcarReporte() {
  /** Cuál equipo se está marcando, para no dejar el botón sin señal mientras sube. */
  const [marcandoId, setMarcandoId] = useState<string | null>(null);

  async function marcarReporte(gps: DispositivoGps) {
    setMarcandoId(gps.id);
    try {
      await marcarQueReporto(gps.id);
      toast.success(`${gps.imei} marcado como reportando hoy.`);
    } catch (error) {
      console.error(error);
      toast.error(mensajeErrorFirestore(error, "marcar el reporte del equipo"));
    } finally {
      setMarcandoId(null);
    }
  }

  return { marcandoId, marcarReporte };
}
