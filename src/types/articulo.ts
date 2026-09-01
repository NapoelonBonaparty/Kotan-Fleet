import type { Timestamp } from "firebase/firestore";

/**
 * Consumibles y material de instalación: cable, arneses, relés, antenas, fusibles.
 *
 * POR QUÉ SON OTRA COSA QUE UN GPS, y por qué no comparten colección: un rastreador es
 * **serializado** —existe la pieza con IMEI 865…753, tiene estado propio e historia propia—. Un
 * cable es **a granel**: a nadie le importa el cable número 47, importa que hay 32 metros y que ayer
 * salieron 4 en una instalación. Meterlos en la misma colección deja documentos con la mitad de los
 * campos vacíos y sin forma de contar nada.
 */

export const CATEGORIAS_ARTICULO = ["CABLE", "ARNES", "ANTENA", "RELE", "FUSIBLE", "CONECTOR", "HERRAMIENTA", "OTRO"] as const;
export type CategoriaArticulo = (typeof CATEGORIAS_ARTICULO)[number];

export const CATEGORIA_ARTICULO_LABELS: Record<CategoriaArticulo, string> = {
  CABLE: "Cable",
  ARNES: "Arnés",
  ANTENA: "Antena",
  RELE: "Relé / corte",
  FUSIBLE: "Fusible",
  CONECTOR: "Conector / terminal",
  HERRAMIENTA: "Herramienta",
  OTRO: "Otro",
};

export const UNIDADES_ARTICULO = ["PIEZA", "METRO", "ROLLO", "CAJA", "JUEGO"] as const;
export type UnidadArticulo = (typeof UNIDADES_ARTICULO)[number];

export const UNIDAD_ARTICULO_LABELS: Record<UnidadArticulo, string> = {
  PIEZA: "Pieza",
  METRO: "Metro",
  ROLLO: "Rollo",
  CAJA: "Caja",
  JUEGO: "Juego",
};

/** Colección Firestore: "articulos". Un documento por ARTÍCULO, no por unidad física. */
export interface Articulo {
  id: string;
  /** Código de barras de la caja (EAN/UPC) o un SKU interno. Es lo que lee la pistola. */
  codigo?: string;
  nombre: string;
  categoria: CategoriaArticulo;
  unidad: UnidadArticulo;
  /** NUNCA se escribe a mano: sale de los movimientos, y siempre dentro de una transacción. */
  existencia: number;
  /** Debajo de esta cantidad el artículo se marca como bajo. 0 = sin alerta. */
  minimo: number;
  ubicacion?: string;
  costoUnitario?: number;
  /** Miniatura de 128 px en data URL. Va en el documento porque la rejilla la pinta. */
  foto?: string | null;
  /** Dar de baja un artículo no lo borra: su historial de movimientos tiene que seguir en pie. */
  activo: boolean;
  fechaAlta: Timestamp;
}

export const TIPOS_MOVIMIENTO = ["ENTRADA", "SALIDA", "AJUSTE"] as const;
export type TipoMovimiento = (typeof TIPOS_MOVIMIENTO)[number];

export const TIPO_MOVIMIENTO_LABELS: Record<TipoMovimiento, string> = {
  ENTRADA: "Entrada",
  SALIDA: "Salida",
  AJUSTE: "Ajuste por conteo",
};

/**
 * Colección Firestore: "movimientos_inventario". Bitácora INMUTABLE: es lo que permite responder
 * «por qué tengo 12 y no 15». Nunca se edita ni se borra un movimiento; un error se corrige con
 * otro movimiento en sentido contrario.
 *
 * `cantidad` es siempre positiva. Qué significa lo dice `tipo`:
 *   ENTRADA → se suma          SALIDA → se resta          AJUSTE → es la existencia CONTADA
 */
export interface MovimientoInventario {
  id: string;
  articuloId: string;
  /** Copia del nombre al momento del movimiento: renombrar un artículo no debe reescribir su historia. */
  articuloNombre: string;
  tipo: TipoMovimiento;
  cantidad: number;
  /** Con cuánto quedó el artículo DESPUÉS de este movimiento. Hace auditable la cuenta completa. */
  existenciaResultante: number;
  motivo?: string;
  usuarioId: string | null;
  fecha: Timestamp;
}
