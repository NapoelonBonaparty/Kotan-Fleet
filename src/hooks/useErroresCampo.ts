import { useCallback, useState } from "react";

import { comportamientoScroll } from "@/utils/movimiento";

export type ErroresCampo<K extends string> = Partial<Record<K, string>>;

/**
 * Errores de formulario campo por campo, en vez de un toast con el primero.
 *
 * POR QUÉ (fase 7 del overhaul): cuatro de los formularios validaban con `return "mensaje"` a la
 * primera falla y lo mostraban en un toast. Si estaban mal las placas Y faltaba el cliente, la
 * persona corregía las placas, reenviaba, y **hasta entonces** se enteraba del segundo problema —
 * un viaje de ida y vuelta por cada error. Y el toast aparecía en una esquina, lejos del campo
 * culpable, sin llevar el foco ni desplazar hacia él.
 *
 * Uso:
 *   const { errores, mostrar, limpiar, limpiarTodos } = useErroresCampo<"placas" | "marca">();
 *   ...
 *   const err = validar();                       // devuelve un objeto, no un string
 *   if (mostrar(err)) return;                    // true = había errores; ya llevó el foco al primero
 *
 * Cada campo con error debe tener `id={campo}` para que el foco lo encuentre, y pintar su mensaje
 * con <CampoError campo={campo} mensaje={errores.campo} />.
 */
export function useErroresCampo<K extends string>() {
  const [errores, setErrores] = useState<ErroresCampo<K>>({});

  /** Limpia el error de un campo en cuanto la persona lo toca: el aviso no debe sobrevivir a la corrección. */
  const limpiar = useCallback((campo: K) => {
    setErrores((prev) => (prev[campo] ? { ...prev, [campo]: undefined } : prev));
  }, []);

  const limpiarTodos = useCallback(() => setErrores({}), []);

  /**
   * Pinta todos los errores y lleva el foco al primero. Devuelve true si había alguno, para poder
   * escribir `if (mostrar(err)) return;`.
   */
  const mostrar = useCallback((nuevos: ErroresCampo<K>) => {
    setErrores(nuevos);
    const primero = (Object.keys(nuevos) as K[]).find((k) => nuevos[k]);
    if (!primero) return false;
    // En el siguiente cuadro, cuando el error ya se pintó: así el desplazamiento no pelea con el
    // re-render, y un lector de pantalla encuentra el mensaje ya asociado al campo.
    requestAnimationFrame(() => {
      const elemento = document.getElementById(String(primero));
      elemento?.scrollIntoView({ block: "center", behavior: comportamientoScroll() });
      elemento?.focus({ preventScroll: true });
    });
    return true;
  }, []);

  return { errores, mostrar, limpiar, limpiarTodos, setErrores };
}
