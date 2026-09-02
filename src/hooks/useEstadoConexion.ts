import { useEffect, useState } from "react";
import { onSnapshot, type Query, type Unsubscribe } from "firebase/firestore";

import { COLLECTIONS } from "@/lib/collections";
import { CONSULTA_DISPOSITIVOS_GPS } from "@/services/gpsService";
import { CONSULTA_MANTENIMIENTOS_ABIERTOS, CONSULTA_MANTENIMIENTOS_RECIENTES } from "@/services/mantenimientoService";
import { CONSULTA_VEHICULOS } from "@/services/vehiculoService";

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

/**
 * Las consultas que se vigilan — IMPORTADAS de los servicios, nunca reescritas aquí.
 *
 * ⚠ HISTORIA (pasos 51–52): la primera versión reescribía las consultas a mano. Primero olvidó
 * el `orderBy` (consulta distinta → segundo listener → tres colecciones descargadas DOBLE);
 * luego el servicio ganó un `limit` que aquí no estaba y volvió a divergir en silencio. La
 * lección quedó en regla: la consulta se define UNA vez, en su servicio, se exporta, y aquí solo
 * se importa. Así es IMPOSIBLE que se vuelvan a separar.
 *
 * Mantenimientos vigila las DOS consultas operativas (abiertos + recientes) porque eso es lo que
 * las pantallas tienen abierto: el contador de pendientes sale gratis de listeners que ya
 * existen. Una orden recién completada sale de «abiertos», pero su fecha es reciente, así que la
 * consulta de recientes la sigue viendo mientras sube.
 */
const CONSULTAS_VIGILADAS: { nombre: string; consulta: Query }[] = [
  { nombre: `${COLLECTIONS.MANTENIMIENTOS}:abiertos`, consulta: CONSULTA_MANTENIMIENTOS_ABIERTOS },
  { nombre: `${COLLECTIONS.MANTENIMIENTOS}:recientes`, consulta: CONSULTA_MANTENIMIENTOS_RECIENTES },
  { nombre: COLLECTIONS.VEHICULOS, consulta: CONSULTA_VEHICULOS },
  { nombre: COLLECTIONS.DISPOSITIVOS_GPS, consulta: CONSULTA_DISPOSITIVOS_GPS },
];

export interface EstadoConexion {
  enLinea: boolean;
  /** Cuántos documentos están guardados en el teléfono esperando servidor. */
  pendientes: number;
  /** true mientras algo viaja. Útil para un «Subiendo…» honesto. */
  sincronizando: boolean;
}

export function useEstadoConexion(): EstadoConexion {
  const [enLinea, setEnLinea] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  // Guarda IDs y no conteos: un mantenimiento abierto Y reciente aparece en dos consultas
  // vigiladas, y sumar conteos lo contaría doble. La unión de IDs dice la verdad.
  const [pendientesPorConsulta, setPendientes] = useState<Record<string, string[]>>({});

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
    const cancelar: Unsubscribe[] = CONSULTAS_VIGILADAS.map(({ nombre, consulta }) =>
      onSnapshot(
        consulta,
        { includeMetadataChanges: true }, // sin esto no llegan los avisos de hasPendingWrites
        (snap) => {
          const ids = snap.docs.filter((d) => d.metadata.hasPendingWrites).map((d) => d.ref.path);
          setPendientes((prev) => (JSON.stringify(prev[nombre] ?? []) === JSON.stringify(ids) ? prev : { ...prev, [nombre]: ids }));
        },
        // Un fallo aquí (reglas, red) no debe tumbar la pantalla: el contador simplemente no se
        // actualiza, que es mejor que romper el trabajo de campo.
        (error) => console.error("[KOTAN Fleet] No se pudo vigilar lo pendiente de subir.", error),
      ),
    );
    return () => cancelar.forEach((c) => c());
  }, []);

  const pendientes = new Set(Object.values(pendientesPorConsulta).flat()).size;
  return { enLinea, pendientes, sincronizando: pendientes > 0 && enLinea };
}
