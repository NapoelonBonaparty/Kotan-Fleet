/**
 * El movimiento de la app y el ajuste del sistema.
 *
 * DECISIÓN (paso 30): por omisión la app se ve IGUAL en todas las máquinas — las animaciones no
 * dependen de si alguien tiene apagados los «efectos de animación» de Windows. La razón y el costo
 * están explicados a fondo en `src/index.css`, en el bloque «MOVIMIENTO»; aquí solo se lee el mismo
 * interruptor para que el CSS y el JavaScript no se puedan desincronizar.
 *
 * El interruptor es una clase en el `<html>`:
 *
 *     <html class="movimiento-del-sistema">   → la app respeta la preferencia de cada quien
 *     <html>                                  → todo el equipo ve lo mismo (por omisión)
 */

/** ¿Esta instalación decidió respetar el ajuste de movimiento del sistema? */
function respetaElAjusteDelSistema(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.classList.contains("movimiento-del-sistema");
}

/**
 * ¿Hay que moverse menos?
 *
 * Solo dice que sí cuando la instalación pidió respetar el sistema **y** el sistema pide reducir
 * movimiento. Sin el interruptor devuelve siempre `false`, que es lo que hace que el desplazamiento
 * suave se vea igual en la máquina de todos.
 */
export function prefiereMenosMovimiento(): boolean {
  if (!respetaElAjusteDelSistema()) return false;
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** `behavior` para scrollIntoView. */
export function comportamientoScroll(): ScrollBehavior {
  return prefiereMenosMovimiento() ? "auto" : "smooth";
}
