import type { Timestamp } from "firebase/firestore";
import type { SimCarrier } from "./common";

/**
 * Líneas SIM: los chips que llevan los rastreadores.
 *
 * POR QUÉ SON UNA COLECCIÓN Y NO TRES CAMPOS DEL GPS —que es como estaban hasta el paso 36—:
 * **una línea sobrevive al equipo**. Cuando un GPS se daña, el chip se pasa a otro; con los datos
 * metidos dentro del rastreador esa historia se perdía y no había forma de contestar preguntas
 * básicas del negocio: qué líneas tengo, cuáles están libres, cuánto pago al mes en telefonía, o si
 * alguien capturó el mismo número en dos equipos.
 *
 * MIGRACIÓN ADITIVA, a propósito: `simCardNumero`, `simCarrier` y `simIccid` **siguen intactos** en
 * el documento del GPS. Nada de lo que ya funcionaba se rompe; el vínculo nuevo es `simId`, y el
 * importador crea las líneas a partir de lo ya capturado sin borrar nada.
 */

export const ESTATUS_SIM = ["EN_STOCK", "ASIGNADA", "SUSPENDIDA", "BAJA"] as const;
export type EstatusSim = (typeof ESTATUS_SIM)[number];

export const ESTATUS_SIM_LABELS: Record<EstatusSim, string> = {
  EN_STOCK: "En stock",
  ASIGNADA: "Asignada a un GPS",
  SUSPENDIDA: "Suspendida",
  BAJA: "Baja / cancelada",
};

/** Colección Firestore: "lineas_sim". Un documento por CHIP físico. */
export interface LineaSim {
  id: string;
  /** Número telefónico de la línea, solo dígitos. Es como la nombra la gente. */
  numero: string;
  /** Los 19 o 20 dígitos impresos en el plástico del chip. Único cuando existe. */
  iccid?: string;
  carrier: SimCarrier;
  estatus: EstatusSim;
  /** GPS donde está puesta ahora, o null si está en stock/suspendida/baja. */
  gpsId: string | null;
  /** Lo que cuesta la línea al mes. Es lo que permite sumar el gasto de telefonía. */
  costoMensual?: number;
  notas?: string;
  fechaAlta: Timestamp;
}
