import type { Timestamp } from "firebase/firestore";

/** Formatea un Timestamp de Firestore como fecha corta en español ("25 ago 2026"). Ausente -> "—". */
export function formatFecha(ts?: Timestamp | null): string {
  if (!ts) return "—";
  return ts.toDate().toLocaleDateString("es-MX", { year: "numeric", month: "short", day: "numeric" });
}

/** Igual que formatFecha, pero además incluye la hora ("25 ago 2026, 3:45 p.m."). Ausente -> "—". */
export function formatFechaHora(ts?: Timestamp | null): string {
  if (!ts) return "—";
  return ts.toDate().toLocaleString("es-MX", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Formatea un número como moneda MXN ("$1,250.00"). Usado en todo el módulo de Finanzas. */
export function formatMoneda(monto: number): string {
  return monto.toLocaleString("es-MX", { style: "currency", currency: "MXN" });
}

/**
 * "YYYY-MM-DD" de HOY en hora local. Se usa como `max` de los <input type="date"> que no deben
 * admitir futuro (nacimiento, inicio de cobro, fecha de pago).
 *
 * Ojo con la implementación: NO se usa `toISOString()`, que trabaja en UTC. En Comitán (UTC-6) eso
 * devuelve la fecha de MAÑANA a partir de las 6 de la tarde — un tope que deja pasar un día de más
 * y, peor, una fecha por defecto equivocada cada tarde. Con los getters locales eso no pasa.
 *
 * Llamarla en un efecto o un callback y guardar el resultado en estado, nunca directamente en el
 * cuerpo del render: `new Date()` en render rompe la regla de pureza (ver nota en facturacion.ts).
 */
export function hoyISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** "YYYY-MM" de HOY en hora local — `max` de los <input type="month"> de períodos de cobro. */
export function mesHoyISO(): string {
  return hoyISO().slice(0, 7);
}

/**
 * Texto listo para comparar en una búsqueda: minúsculas y SIN ACENTOS.
 *
 * POR QUÉ (fase 6 del overhaul): los trece filtros del proyecto usaban solo `.toLowerCase()`. En un
 * padrón mexicano eso significa que «munoz» no encuentra a Muñoz, «garcia» no encuentra a García y
 * «rodriguez» no encuentra a Rodríguez — y quien captura casi nunca escribe los acentos. La
 * normalización NFD ya existía en el proyecto (plateOcrService.ts) pero no había llegado a las
 * búsquedas.
 */
export function normalizarTexto(valor: string | number | null | undefined): string {
  return String(valor ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

/** ¿El campo contiene la consulta, ignorando mayúsculas y acentos? La consulta ya viene normalizada. */
export function incluyeTexto(campo: string | number | null | undefined, consultaNormalizada: string): boolean {
  return normalizarTexto(campo).includes(consultaNormalizada);
}

/** Solo los dígitos de un texto. */
export function soloDigitos(valor: string | null | undefined): string {
  return String(valor ?? "").replace(/\D/g, "");
}

/**
 * Busca un teléfono como la gente lo escribe.
 *
 * El expediente pinta «961 123 4567» pero el valor guardado no tiene espacios, así que copiar lo que
 * la propia app muestra y pegarlo en el buscador NO encontraba nada. Comparando solo los dígitos, da
 * igual si se escribe con espacios, con guiones o de corrido.
 */
export function coincideTelefono(telefono: string | null | undefined, consulta: string): boolean {
  const digitosConsulta = soloDigitos(consulta);
  if (!digitosConsulta) return false;
  return soloDigitos(telefono).includes(digitosConsulta);
}

/**
 * Teléfono legible: «961 123 4567». Vivía como función local del expediente del cliente, así que el
 * expediente del vehículo pintaba el MISMO teléfono crudo — una de las divergencias que fueron
 * apareciendo entre los dos expedientes por haberse copiado el esqueleto y no la implementación.
 * Ver `coincideTelefono` para el otro lado del problema: buscarlo como aquí se muestra.
 */
export function formatearTelefono(tel?: string | null): string {
  if (!tel) return "—";
  const limpio = soloDigitos(tel);
  if (limpio.length === 10) return `${limpio.slice(0, 3)} ${limpio.slice(3, 6)} ${limpio.slice(6)}`;
  return tel;
}
