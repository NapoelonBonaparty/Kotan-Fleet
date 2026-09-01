import type { Timestamp } from "firebase/firestore";
import type { EstatusGPS, SimCarrier, TipoEventoGPS } from "./common";

/** Colección Firestore: "dispositivos_gps". */
export interface DispositivoGps {
  id: string;
  /** IMEI de 15 dígitos, único e indexado. */
  imei: string;
  numeroSerie?: string;
  marcaModelo: string;
  simCardNumero?: string;
  simCarrier?: SimCarrier;
  simIccid?: string;
  /** Línea SIM de la colección `lineas_sim` (paso 36). Los tres campos de arriba se conservan
   *  a propósito: son los que tienen los equipos dados de alta antes de que existiera esa
   *  colección, y borrarlos habría roído datos reales sin ganar nada. */
  simId?: string | null;
  estatus: EstatusGPS;
  /** Vehículo donde está instalado, o null si está en stock/reparación/baja. */
  vehiculoId: string | null;
  tecnicoResponsableId?: string | null;
  fechaIngreso: Timestamp;
  fechaInstalacion?: Timestamp | null;
}

/** Colección Firestore: "historial_gps_traspasos". Bitácora inmutable de eventos por GPS. */
export interface HistorialGpsTraspaso {
  id: string;
  gpsId: string;
  imei: string;
  tipoEvento: TipoEventoGPS;
  vehiculoAnteriorId?: string | null;
  vehiculoNuevoId?: string | null;
  tecnicoId?: string | null;
  motivo?: string;
  fechaEvento: Timestamp;
}
