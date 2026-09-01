import { useEffect, useRef } from "react";
import { toast } from "sonner";

import { aplicarEnlacesPendientes } from "@/services/instalacionCampoService";

/**
 * Aplica los enlaces GPS↔vehículo que quedaron esperando señal (paso 49).
 *
 * POR QUÉ HACE FALTA: cerrar una instalación sin internet guarda todo el trabajo del instalador,
 * pero el enlace del equipo con el vehículo necesita una transacción de Firestore —y las
 * transacciones exigen servidor. La intención queda anotada en la orden y este hook la ejecuta
 * en cuanto vuelve la conexión, con la MISMA transacción y sus mismos candados.
 *
 * SE MONTA UNA SOLA VEZ, en AppLayout: si viviera en cada pantalla, dos pantallas abiertas
 * intentarían aplicar el mismo enlace a la vez.
 */
export function useEnlacesPendientes() {
  /** Evita que dos disparos seguidos (volver la red + volver a la pestaña) se pisen. */
  const trabajando = useRef(false);

  useEffect(() => {
    async function intentar() {
      if (trabajando.current || !navigator.onLine) return;
      trabajando.current = true;
      try {
        const aplicados = await aplicarEnlacesPendientes();
        if (aplicados > 0) {
          toast.success(
            aplicados === 1
              ? "Se enlazó el GPS que quedó pendiente por falta de señal."
              : `Se enlazaron ${aplicados} GPS que quedaron pendientes por falta de señal.`,
          );
        }
      } catch (error) {
        // Sin ruido: si falla, se reintenta en el próximo evento. Lo que NO se hace nunca es
        // borrar la intención — el trabajo del instalador no se pierde por un intento fallido.
        console.error("[KOTAN Fleet] No se pudieron aplicar los enlaces pendientes.", error);
      } finally {
        trabajando.current = false;
      }
    }

    // Al abrir la app (por si se cerró sin señal) y cada vez que vuelva la conexión.
    void intentar();
    window.addEventListener("online", intentar);
    return () => window.removeEventListener("online", intentar);
  }, []);
}
