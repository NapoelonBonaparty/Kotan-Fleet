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
}
