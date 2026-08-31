import { useState } from "react";

/**
 * Pinta una lista larga por tandas.
 *
 * El problema: a escala real Vehículos son ~1,500 filas × ~57 nodos DOM = ~85,000 nodos, y
 * Lighthouse ya marca error a partir de 1,400. Clientes suma otros ~30,000 más 500 <img>.
 * No se usa una librería de virtualización a propósito (el proyecto no agrega dependencias):
 * con tandas se resuelve el problema real —el navegador construyendo decenas de miles de nodos—
 * sin código nuevo delicado de altura de fila y restauración de scroll.
 *
 * Filtros y búsqueda siguen trabajando sobre el TOTAL: esto solo limita lo que se pinta.
 */
export const FILAS_POR_TANDA = 100;

export interface Paginacion<T> {
  /** Lo que hay que pintar. */
  visibles: T[];
  hayMas: boolean;
  restantes: number;
  total: number;
  mostrarMas: () => void;
  mostrarTodos: () => void;
}

export function usePaginacion<T>(items: T[], tanda: number = FILAS_POR_TANDA): Paginacion<T> {
  const [estado, setEstado] = useState<{ origen: T[]; limite: number }>({ origen: items, limite: tanda });

  // Si cambió el conjunto (otro filtro, otra búsqueda, o llegó un snapshot nuevo) se vuelve a la
  // primera tanda. Se ajusta DURANTE el render —el patrón que documenta React para "ajustar el
  // estado cuando cambian las props"— y no con un efecto, que pintaría un render de más con la
  // lista vieja. Nota conocida: una escritura de cualquier usuario reinicia el «mostrar más».
  let limite = estado.limite;
  if (estado.origen !== items) {
    limite = tanda;
    setEstado({ origen: items, limite: tanda });
  }

  const visibles = items.length <= limite ? items : items.slice(0, limite);

  return {
    visibles,
    hayMas: items.length > limite,
    restantes: Math.max(0, items.length - limite),
    total: items.length,
    mostrarMas: () => setEstado((prev) => ({ origen: items, limite: prev.limite + tanda })),
    mostrarTodos: () => setEstado({ origen: items, limite: items.length }),
  };
}
