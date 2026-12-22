import { ESTATUS_GPS_LABELS, TIPO_EVENTO_GPS_LABELS, type DispositivoGps, type EstatusGPS, type HistorialGpsTraspaso, type Vehiculo } from "@/types";

/**
 * Cómo se lee en español cada renglón de la bitácora `historial_gps_traspasos`.
 *
 * Es puro y vive aparte de la pantalla para que el banco lo pruebe. La misma bitácora se puede leer
 * desde dos lados:
 *   - desde el EQUIPO (lo normal): «Instalado en DMX421B», «Traspaso de CS73211 a DPR119C»;
 *   - desde la UNIDAD, cuando hoy no trae GPS: «Su GPS ··4562 (Teltonika) se pasó a DPR119C».
 */
export interface ContextoHistorial {
  vehiculosPorId: Map<string, Pick<Vehiculo, "placas">>;
  /** Si viene, los eventos se cuentan desde esta unidad y no desde el equipo. */
  unidadId?: string;
  dispositivosPorId?: Map<string, Pick<DispositivoGps, "imei" | "marcaModelo">>;
}

/** La unidad se pudo haber eliminado después: se dice, en vez de dejar el renglón a medias. */
const UNIDAD_ELIMINADA = "una unidad que ya no está en el sistema";

function nombreEquipo(ev: HistorialGpsTraspaso, dispositivos?: ContextoHistorial["dispositivosPorId"]): string {
  const equipo = dispositivos?.get(ev.gpsId);
  const imei = equipo?.imei ?? ev.imei;
  const final = imei ? ` ··${imei.slice(-4)}` : "";
  return `GPS${final}${equipo?.marcaModelo ? ` (${equipo.marcaModelo})` : ""}`;
}

export function describirEvento(ev: HistorialGpsTraspaso, { vehiculosPorId, unidadId, dispositivosPorId }: ContextoHistorial): string {
  const placas = (id: string) => vehiculosPorId.get(id)?.placas ?? UNIDAD_ELIMINADA;
  const nuevo = ev.vehiculoNuevoId;
  const anterior = ev.vehiculoAnteriorId;

  if (unidadId) {
    const equipo = nombreEquipo(ev, dispositivosPorId);
    if (nuevo === unidadId) return anterior ? `Recibió el ${equipo}, que venía de ${placas(anterior)}` : `Se le instaló el ${equipo}`;
    if (anterior === unidadId) return nuevo ? `Su ${equipo} se pasó a ${placas(nuevo)}` : `Se le quitó el ${equipo}`;
  }

  switch (ev.tipoEvento) {
    case "INSTALACION":
      return nuevo ? `Instalado en ${placas(nuevo)}` : TIPO_EVENTO_GPS_LABELS.INSTALACION;
    case "TRASPASO_VEHICULO":
      if (nuevo && anterior) return `Traspaso de ${placas(anterior)} a ${placas(nuevo)}`;
      return nuevo ? `Traspaso a ${placas(nuevo)}` : TIPO_EVENTO_GPS_LABELS.TRASPASO_VEHICULO;
    case "CAMBIO_GPS_DESMONTE":
      // `cambiarEstatusGps` también escribe este tipo cuando solo se manda a reparación o a almacén:
      // sin unidad de por medio no hubo ningún desmonte.
      return anterior ? `Desmontado de ${placas(anterior)}` : "Cambio de estatus";
    default:
      return TIPO_EVENTO_GPS_LABELS[ev.tipoEvento] ?? ev.tipoEvento;
  }
}

/** El motivo automático se guarda con la clave interna («Cambio de estatus a EN_REPARACION»). */
export function motivoLegible(motivo?: string | null): string {
  return (motivo ?? "").replace(/\b(EN_STOCK|INSTALADO|EN_REPARACION|BAJA_DEFECTUOSO|EXTRAVIADO)\b/g, (clave) => `«${ESTATUS_GPS_LABELS[clave as EstatusGPS]}»`);
}
