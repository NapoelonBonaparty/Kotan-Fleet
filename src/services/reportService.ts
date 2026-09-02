/**
 * Cara pública de la exportación de reportes. **No importa jspdf ni xlsx**: los trae con
 * import() dinámico desde `reportExporters.ts` en el momento del clic.
 *
 * Antes las nueve páginas y las dos librerías entraban en el bundle inicial: todo el que abría el
 * login descargaba ~1.2 MB de código de exportación que quizá nunca iba a usar.
 */
import { hoyISO } from "@/utils/format";

export async function exportarPDF(
  titulo: string,
  columnas: string[],
  filas: (string | number)[][],
  nombreArchivo: string,
  /** Cifras clave que se imprimen antes de la tabla (paso 59). */
  resumen?: { etiqueta: string; valor: string | number }[],
): Promise<void> {
  const { generarPDF } = await import("@/services/reportExporters");
  generarPDF(titulo, columnas, filas, nombreArchivo, resumen);
}

export async function exportarExcel(
  hojaNombre: string,
  columnas: string[],
  filas: (string | number)[][],
  nombreArchivo: string,
): Promise<void> {
  const { generarExcel } = await import("@/services/reportExporters");
  generarExcel(hojaNombre, columnas, filas, nombreArchivo);
}

/** Nombre de archivo con la fecha de hoy, ej. "vehiculos_2026-08-25".
 *  hoyISO() y no toISOString(): este último trabaja en UTC y en Comitán (UTC-6) devuelve la fecha
 *  de MAÑANA a partir de las 6 de la tarde — el archivo salía fechado un día adelante. */
export function nombreConFecha(base: string): string {
  return `${base}_${hoyISO()}`;
}
