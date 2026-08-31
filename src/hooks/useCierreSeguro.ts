import { useState } from "react";

/**
 * Intercepta el cierre de un diálogo cuando hay trabajo capturado sin guardar.
 *
 * El problema que resuelve: Radix llama a `onOpenChange(false)` para las TRES formas de salir —la
 * tecla ESC, un clic fuera del diálogo y la ✕ del encabezado—, y los formularios del proyecto la
 * conectaban directo al `onOpenChange` del padre. Resultado: media alta de cliente capturada, un
 * clic de más fuera del recuadro, y todo perdido sin una sola pregunta. Es el accidente más fácil
 * de tener en toda la app y el único que no deja rastro de qué pasó.
 *
 * Uso:
 *   const guarda = useCierreSeguro(tocado && !guardando, onOpenChange);
 *   <Dialog open={open} onOpenChange={guarda.alCambiarApertura}>
 *   <ConfirmarDescarte open={guarda.confirmandoDescarte} onOpenChange={guarda.setConfirmandoDescarte}
 *                      onDescartar={guarda.descartar} />
 *
 * `hayCambios` debe venir en false mientras se está guardando: si no, el cierre automático que hace
 * el propio formulario tras guardar bien dispararía la pregunta.
 */
export function useCierreSeguro(hayCambios: boolean, cerrar: (abierto: boolean) => void) {
  const [confirmandoDescarte, setConfirmandoDescarte] = useState(false);

  function alCambiarApertura(abierto: boolean) {
    if (!abierto && hayCambios) {
      setConfirmandoDescarte(true);
      return;
    }
    cerrar(abierto);
  }

  function descartar() {
    setConfirmandoDescarte(false);
    cerrar(false);
  }

  return { confirmandoDescarte, setConfirmandoDescarte, alCambiarApertura, descartar };
}
