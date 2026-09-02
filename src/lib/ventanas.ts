import { Timestamp } from "firebase/firestore";

/**
 * Cortes de tiempo ESTABLES para las suscripciones con ventana (paso 53).
 *
 * POR QUÉ SON CONSTANTES DE MÓDULO Y NO `new Date()` EN CADA PANTALLA: Firestore comparte el
 * listener solo cuando la consulta es IDÉNTICA. Si cada pantalla calculara su propio corte con
 * `Timestamp.now()`, cada una tendría un timestamp distinto por milisegundos → consultas
 * distintas → listeners duplicados → colecciones descargadas dos y tres veces. Exactamente la
 * regresión del paso 51 (useEstadoConexion), pero disfrazada. Calculados UNA vez al cargar la
 * app, todas las pantallas comparten el mismo corte y el mismo listener.
 *
 * El corte va al PRIMER DÍA del mes para que "este mes" siempre quede completo dentro de la
 * ventana — los KPI de ingresos del mes dependen de eso.
 */
function inicioDeMesHaceMeses(meses: number): Timestamp {
  const hoy = new Date();
  return Timestamp.fromDate(new Date(hoy.getFullYear(), hoy.getMonth() - meses, 1));
}

/** Inicio del mes en curso — la ventana por defecto de Finanzas (los KPI son "del mes"). */
export const CORTE_MES_ACTUAL = inicioDeMesHaceMeses(0);

/** 12 meses atrás (incluyendo el mes en curso) — el segundo nivel del historial de pagos. */
export const CORTE_12_MESES = inicioDeMesHaceMeses(11);

/** 3 meses atrás — la ventana de mantenimientos recientes (los abiertos van aparte, TODOS). */
export const CORTE_3_MESES = inicioDeMesHaceMeses(2);
