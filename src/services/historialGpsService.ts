import { collection, limit, onSnapshot, orderBy, query, where, type Unsubscribe } from "firebase/firestore";

import { db } from "@/lib/firebase";
import { COLLECTIONS } from "@/lib/collections";
import type { HistorialGpsTraspaso } from "@/types";

const MAX_EVENTOS = 200;

/**
 * Suscripción de solo lectura a la bitácora de traspasos de GPS (la escriben internamente las
 * funciones transaccionales de gpsService.ts — instalarGpsEnVehiculo, desinstalarGpsDeVehiculo,
 * traspasarGpsAVehiculo — cada vez que se instala/quita/traspasa un GPS, sea desde Vehículos o
 * desde un Mantenimiento). Limitada a los últimos 200 eventos; no hay paginación todavía.
 */
export function subscribeHistorialTraspasos(
  onData: (eventos: HistorialGpsTraspaso[]) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  const q = query(collection(db, COLLECTIONS.HISTORIAL_GPS_TRASPASOS), orderBy("fechaEvento", "desc"), limit(MAX_EVENTOS));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HistorialGpsTraspaso, "id">) }))),
    onError,
  );
}

/** Lo más reciente primero. Se ordena aquí y no en la consulta para no exigir un índice compuesto. */
function deRecienteAViejo(a: HistorialGpsTraspaso, b: HistorialGpsTraspaso): number {
  return (b.fechaEvento?.toMillis?.() ?? 0) - (a.fechaEvento?.toMillis?.() ?? 0);
}

/**
 * Los movimientos de GPS donde aparece UNA unidad: los equipos que se le pusieron y los que se le
 * quitaron. Es lo que se muestra cuando la unidad no trae GPS hoy (si trae, se muestra la historia
 * de ese equipo, con `subscribeHistorialGps`).
 *
 * Son dos consultas de pura igualdad —Firestore no sabe hacer «campo A o campo B» sin índice— que
 * se juntan aquí. No se entrega nada hasta que llegaron LAS DOS: con una sola, la lista saldría
 * incompleta un instante y se leería como si fuera todo.
 */
export function subscribeHistorialDeVehiculo(
  vehiculoId: string,
  onData: (eventos: HistorialGpsTraspaso[]) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  const partes: Partial<Record<"vehiculoNuevoId" | "vehiculoAnteriorId", HistorialGpsTraspaso[]>> = {};

  const cancelar = (["vehiculoNuevoId", "vehiculoAnteriorId"] as const).map((campo) =>
    onSnapshot(
      query(collection(db, COLLECTIONS.HISTORIAL_GPS_TRASPASOS), where(campo, "==", vehiculoId)),
      (snap) => {
        partes[campo] = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HistorialGpsTraspaso, "id">) }));
        if (!partes.vehiculoNuevoId || !partes.vehiculoAnteriorId) return;
        const porId = new Map([...partes.vehiculoNuevoId, ...partes.vehiculoAnteriorId].map((e) => [e.id, e]));
        onData([...porId.values()].sort(deRecienteAViejo));
      },
      onError,
    ),
  );
  return () => cancelar.forEach((c) => c());
}
