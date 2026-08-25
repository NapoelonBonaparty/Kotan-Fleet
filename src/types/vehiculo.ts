import type { Timestamp } from "firebase/firestore";
import type { EstatusVehiculo, TipoVehiculo } from "./common";

/** Colección Firestore: "vehiculos". */
export interface Vehiculo {
  id: string;
  placas: string;
  numeroEconomico?: string;
  marca: string;
  modelo: string;
  anio: number;
  color?: string;
  numeroSerieVin?: string;
  tipoVehiculo: TipoVehiculo;
  clienteId: string;
  /** Referencia al GPS actualmente instalado (id de dispositivos_gps), o null si no tiene. */
  gpsId: string | null;
  estatus: EstatusVehiculo;
  kilometrajeActual?: number;
  fechaCreacion: Timestamp;
}
