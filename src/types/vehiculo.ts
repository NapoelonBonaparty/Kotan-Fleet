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
  /**
   * Estado de cuenta DENORMALIZADO (paso 53): los meses "YYYY-MM" que ya tienen mensualidad
   * pagada. Lo mantiene pagoService en el mismo lote atómico que escribe el pago, y gracias a él
   * la cartera vencida se calcula leyendo SOLO vehículos — cero lecturas de `pagos` en Dashboard
   * y Finanzas (plan Spark).
   *
   * `undefined` = todavía no inicializado (vehículo anterior a este paso). En ese estado las
   * pantallas muestran «—» y un botón de inicializar — NUNCA una cifra inventada. Ver
   * `recalcularEstadosCuenta` en pagoService.ts, que también es el auto-reparador si algún día
   * se desincronizara.
   */
  periodosPagados?: string[];
  fechaCreacion: Timestamp;
}
