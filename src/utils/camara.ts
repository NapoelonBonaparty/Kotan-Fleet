/**
 * ¿Tiene sentido siquiera ofrecer el botón de cámara en este dispositivo?
 *
 * Vive aparte del componente a propósito: mezclar utilidades y componentes en un mismo archivo
 * rompe el refresco rápido de React en desarrollo (regla `react(only-export-components)`).
 */
export function hayCamaraDisponible(): boolean {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
}
