/**
 * ¿La persona pidió reducir el movimiento en su sistema?
 *
 * El CSS ya frena animaciones y transiciones (ver `index.css`), pero el desplazamiento suave se
 * pide desde JavaScript y hay que preguntarlo aparte. Quien activa esta preferencia suele hacerlo
 * por mareo, migraña o vértigo: un scroll animado es justo lo que le cae mal.
 */
export function prefiereMenosMovimiento(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** `behavior` para scrollIntoView, respetando la preferencia del sistema. */
export function comportamientoScroll(): ScrollBehavior {
  return prefiereMenosMovimiento() ? "auto" : "smooth";
}
