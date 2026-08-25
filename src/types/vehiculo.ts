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
  /**
   * Cuota mensual del servicio de monitoreo GPS de este vehículo. Ausente o 0 = este vehículo no
   * se factura — no aparece en Finanzas ni genera atrasos (así los vehículos que ya existían antes
   * de este módulo no le "inventan" deuda a nadie el día que se activa). Ver
   * src/utils/facturacion.ts y PROJECT_SPEC.md sección 9.8.
   */
  cuotaMensual?: number;
  /** Desde cuándo se factura. Si `cuotaMensual` está definida pero esto no, se usa `fechaCreacion`. */
  fechaInicioCobro?: Timestamp | null;
  fechaCreacion: Timestamp;
}
