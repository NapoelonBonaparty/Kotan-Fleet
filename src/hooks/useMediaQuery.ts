import { useCallback, useSyncExternalStore } from "react";

/**
 * ¿Se cumple esta condición de pantalla? Para cuando el celular necesita OTRA pieza (tarjetas en vez
 * de tabla) y no solo otras clases: así se pinta una sola de las dos, y no ambas con una escondida.
 */
export function useMediaQuery(consulta: string): boolean {
  const suscribir = useCallback(
    (avisar: () => void) => {
      const lista = window.matchMedia(consulta);
      lista.addEventListener("change", avisar);
      return () => lista.removeEventListener("change", avisar);
    },
    [consulta],
  );
  return useSyncExternalStore(suscribir, () => window.matchMedia(consulta).matches);
}

/** Desde aquí caben las tablas completas; por debajo se usan tarjetas. Mismo corte que PanelDetalle. */
export const PANTALLA_ANCHA = "(min-width: 1024px)";
