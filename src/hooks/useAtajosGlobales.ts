import { useEffect } from "react";

/**
 * Atajos de teclado de toda la app (paso 44). Se monta UNA vez, en AppLayout.
 *
 * - «/» enfoca la búsqueda de la página en la que estés (el primer input con `data-busqueda`
 *   visible). No hace nada si ya estás escribiendo en un campo o si hay un diálogo abierto.
 * - «Escape» dentro de una búsqueda con texto: la limpia (y te deja ahí, listo para escribir).
 * - «Ctrl+Enter» (o ⌘+Enter): envía el formulario del diálogo de hasta arriba — guardar sin
 *   soltar el teclado. Si el diálogo de hasta arriba no tiene formulario (un panel del selector,
 *   una confirmación), no hace nada.
 *
 * Todo va por un solo listener en `window`: nada que recordar en cada página, nada que se pueda
 * desincronizar. Las páginas solo marcan su caja con `data-busqueda`.
 */
export function useAtajosGlobales() {
  useEffect(() => {
    function esCampoDeTexto(el: Element | null): boolean {
      if (!el) return false;
      const tag = el.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (el as HTMLElement).isContentEditable;
    }

    function onKeyDown(e: KeyboardEvent) {
      // ── «/» → a la búsqueda ─────────────────────────────────────────────────────────────
      if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (esCampoDeTexto(document.activeElement)) return; // se está escribiendo: la «/» es texto
        if (document.querySelector('[role="dialog"]')) return; // la búsqueda está tapada
        const busqueda = Array.from(document.querySelectorAll<HTMLInputElement>("input[data-busqueda]")).find(
          // offsetParent nulo = oculto (otra pestaña, colapsado). El primero visible es el bueno.
          (n) => n.offsetParent !== null,
        );
        if (busqueda) {
          e.preventDefault();
          busqueda.focus();
          busqueda.select();
        }
        return;
      }

      // ── Escape en la búsqueda → limpiarla ───────────────────────────────────────────────
      if (e.key === "Escape") {
        const activo = document.activeElement as HTMLInputElement | null;
        if (activo?.matches?.("input[data-busqueda]") && activo.value !== "") {
          e.preventDefault();
          // El input lo controla React: se escribe por el setter NATIVO y se avisa con un evento
          // 'input' con burbujeo, que es lo que React escucha — un `.value = ""` a secas pintaría
          // el campo vacío pero el estado (y la tabla filtrada) se quedarían como estaban.
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
          setter?.call(activo, "");
          activo.dispatchEvent(new Event("input", { bubbles: true }));
        }
        return;
      }

      // ── Ctrl/⌘+Enter → guardar el diálogo de hasta arriba ───────────────────────────────
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        const dialogos = document.querySelectorAll('[role="dialog"]');
        const tope = dialogos[dialogos.length - 1];
        const form = tope?.querySelector("form");
        if (form) {
          e.preventDefault();
          // requestSubmit pasa por el onSubmit de React (con su validación), igual que el botón.
          form.requestSubmit();
        }
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
