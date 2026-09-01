import type { Timestamp } from "firebase/firestore";
import type { EstatusMantenimiento, TipoServicioMantenimiento } from "./common";

/** Colección Firestore: "mantenimientos". */
export interface Mantenimiento {
  id: string;
  vehiculoId: string;
  tipoServicio: TipoServicioMantenimiento;
  gpsAnteriorId?: string | null;
  gpsNuevoId?: string | null;
  tecnicoId?: string | null;
  observaciones?: string;
  evidenciasFotosUrls?: string[];
  estatus: EstatusMantenimiento;
  fechaProgramada?: Timestamp | null;
  fechaRealizada?: Timestamp | null;
  /**
   * Instalación cerrada en campo SIN señal: el trabajo del técnico ya está guardado, pero el
   * enlace GPS↔vehículo necesita una transacción (y por tanto servidor). Queda aquí la intención
   * y `useEnlacesPendientes` la aplica al reconectar. Ver instalacionCampoService (paso 49).
   * null / ausente = no hay nada pendiente.
   */
  enlaceGpsPendiente?: { gpsId: string; vehiculoId: string; tecnicoId: string } | null;
}
