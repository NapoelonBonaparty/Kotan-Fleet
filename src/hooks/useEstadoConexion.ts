import { useEffect, useState } from "react";
import { collection, onSnapshot, type Unsubscribe } from "firebase/firestore";

import { db } from "@/lib/firebase";
import { COLLECTIONS } from "@/lib/collections";

/**
 * ¿Hay señal, y queda algo por subir? (paso 49)
 *
 * El instalador trabaja donde no siempre hay cobertura, así que la app tiene que decirle la
 * verdad: si está guardando en el teléfono o si ya viajó al servidor. Sin ese aviso, la duda
 * razonable es «¿se perdió mi trabajo?» — y la respuesta es que no, pero hay que decirlo.
 *
 * DE DÓNDE SALE CADA DATO:
 *
 * - `enLinea`: `navigator.onLine` más los eventos online/offline del navegador. Ojo con lo que
 *   significa: es "hay interfaz de red", no "el servidor responde". Sirve para el caso común
 *   (modo avión, sin datos) y es instantáneo.
 *
 * - `pendientes`: lo que de verdad importa. Firestore marca cada snapshot con
 *   `metadata.hasPendingWrites` cuando trae escrituras que todavía no confirma el servidor. Se
 *   escucha ese indicador en las colecciones donde escribe el instalador y se cuentan las que
 *   están en vuelo. Es la fuente honesta: dice "tu trabajo está guardado pero no ha subido",
 *   independientemente de lo que opine `navigator.onLine`.
 *
 * POR QUÉ NO SE INVENTÓ UNA COLA PROPIA: Firestore ya guarda las escrituras en IndexedDB y las
 * reintenta solo al volver la red (ver `persistentLocalCache` en lib/firebase.ts). Una cola
 * paralela sería una segunda fuente de verdad que se puede desincronizar de la primera.
 */

/** Las colecciones que toca el instalador en campo. Son las que se vigilan. */
const COLECCIONES_VIGILADAS = [COLLECTIONS.MANTENIMIENTOS, COLLECTIONS.VEHICULOS, COLLECTIONS.DISPOSITIVOS_GPS];

export interface EstadoConexion {
  enLinea: boolean;
  /** Cuántos documentos están guardados en el teléfono esperando servidor. */
  pendientes: number;
  /** true mientras algo viaja. Útil para un «Subiendo…» honesto. */
  sincronizando: boolean;
}

export function useEstadoConexion(): EstadoConexion {
  const [enLinea, setEnLinea] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  const [pendientesPorColeccion, setPendientes] = useState<Record<string, number>>({});

  useEffect(() => {
    const subir = () => setEnLinea(true);
    const bajar = () => setEnLinea(false);
    window.addEventListener("online", subir);
    window.addEventListener("offline", bajar);
    return () => {
      window.removeEventListener("online", subir);
      window.removeEventListener("offline", bajar);
    };
  }, []);

  useEffect(() => {
    const cancelar: Unsubscribe[] = COLECCIONES_VIGILADAS.map((nombre) =>
      onSnapshot(
        collection(db, nombre),
        { includeMetadataChanges: true }, // sin esto no llegan los avisos de hasPendingWrites
        (snap) => {
          const cuantos = snap.docs.filter((d) => d.metadata.hasPendingWrites).length;
          setPendientes((prev) => (prev[nombre] === cuantos ? prev : { ...prev, [nombre]: cuantos }));
        },
        // Un fallo aquí (reglas, red) no debe tumbar la pantalla: el contador simplemente no se
        // actualiza, que es mejor que romper el trabajo de campo.
        (error) => console.error("[KOTAN Fleet] No se pudo vigilar lo pendiente de subir.", error),
      ),
    );
    return () => cancelar.forEach((c) => c());
  }, []);

  const pendientes = Object.values(pendientesPorColeccion).reduce((suma, n) => suma + n, 0);
  return { enLinea, pendientes, sincronizando: pendientes > 0 && enLinea };
}
