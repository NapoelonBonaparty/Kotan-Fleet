import type { Timestamp } from "firebase/firestore";
import type { ConceptoPago, MetodoPago } from "./common";

/** Colección Firestore: "pagos". Registra un cobro — mensualidad de monitoreo, instalación, etc. */
export interface Pago {
  id: string;
  clienteId: string;
  /**
   * Vehículos que cubre este pago — puede ser uno, varios (un cliente que paga de un jalón por
   * varias unidades) o ninguno (pago general del cliente, no ligado a un vehículo en particular).
   */
  vehiculoIds: string[];
  concepto: ConceptoPago;
  /**
   * Meses "YYYY-MM" que cubre este pago — solo tiene sentido cuando concepto === "Mensualidad"
   * (para cualquier otro concepto, siempre []). Un mismo pago puede cubrir varios meses de golpe
   * (alguien que se pone al corriente de un jalón). Ver src/utils/facturacion.ts para cómo se usa
   * esto para calcular atrasos.
   */
  periodos: string[];
  monto: number;
  metodoPago: MetodoPago;
  fechaPago: Timestamp;
  referencia?: string;
  notas?: string;
  /** uid de quién registró el pago — no cambia si el pago se edita después. */
  registradoPorUid: string;
  creadoEn: Timestamp;
}
