/**
 * Valida un IMEI o identificador/serie de GPS.
 * Admite el estándar GSM de 15 dígitos numéricos, códigos de barras (10-18 dígitos)
 * y series alfanuméricas de rastreadores (8 a 20 caracteres alfanuméricos o guiones).
 */
export function isValidImei(code: string): boolean {
  const clean = code.trim();
  return /^[A-Za-z0-9-]{8,20}$/.test(clean);
}

/** Verifica si es un IMEI estándar GSM de exactamente 15 dígitos numéricos. */
export function isStandard15DigitImei(code: string): boolean {
  return /^\d{15}$/.test(code.trim());
}

/** Validación laxa de placas mexicanas: letras/números, sin espacios, 5-8 caracteres. */
export function isValidPlaca(code: string): boolean {
  return /^[A-Za-z0-9-]{5,8}$/.test(code.trim());
}

/** Normaliza placas a mayúsculas sin espacios para comparaciones/consultas consistentes. */
export function normalizePlaca(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, "");
}

/**
 * Validación laxa de RFC (persona física: 13 caracteres, persona moral: 12). No valida el
 * dígito verificador, solo el formato general — suficiente para atrapar errores de captura.
 */
export function isValidRfc(rfc: string): boolean {
  const value = rfc.trim().toUpperCase();
  return /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(value);
}

/** Validación laxa de teléfono mexicano: 10 dígitos, permite espacios/guiones al capturar. */
export function isValidTelefono(telefono: string): boolean {
  return /^\d{10}$/.test(telefono.replace(/[\s-]/g, ""));
}

/** Validación básica de correo electrónico. */
export function isValidCorreo(correo: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo.trim());
}

/**
 * Un VIN (número de serie) estándar (ISO 3779) tiene 17 caracteres alfanuméricos y nunca usa
 * las letras I, O, Q (se confunden con 1 y 0). No valida el dígito verificador, solo el formato
 * general — suficiente para atrapar errores de captura antes de intentar decodificarlo.
 */
export function isValidVin(vin: string): boolean {
  return /^[A-HJ-NPR-Z0-9]{17}$/.test(vin.trim().toUpperCase());
}
