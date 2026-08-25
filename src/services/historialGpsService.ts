import { collection, limit, onSnapshot, orderBy, query, type Unsubscribe } from "firebase/firestore";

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
