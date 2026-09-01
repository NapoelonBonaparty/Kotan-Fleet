import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";

import { db } from "@/lib/firebase";
import { COLLECTIONS } from "@/lib/collections";
import { soloDigitos } from "@/utils/format";
import type { DispositivoGps, EstatusSim, LineaSim, SimCarrier } from "@/types";

/**
 * Líneas SIM. Ver el comentario de cabecera de `types/sim.ts` para el porqué de la colección.
 *
 * La operación importante es `asignarSimAGps`, y va en TRANSACCIÓN por la misma razón que
 * `instalarGpsEnVehiculo`: son dos documentos que tienen que quedar de acuerdo (la línea apunta al
 * equipo y el equipo apunta a la línea). Si se escribieran por separado y fallara el segundo,
 * quedaría un chip "asignado" a un GPS que no lo reconoce, y nadie se enteraría hasta que alguien
 * fuera a buscarlo físicamente.
 */

export interface LineaSimFormData {
  numero: string;
  iccid?: string;
  carrier: SimCarrier;
  costoMensual?: number;
  notas?: string;
}

export function subscribeLineasSim(onData: (lineas: LineaSim[]) => void, onError?: (e: unknown) => void): Unsubscribe {
  const q = query(collection(db, COLLECTIONS.LINEAS_SIM), orderBy("numero"));
  return onSnapshot(q, (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LineaSim, "id">) }))), onError);
}

/**
 * ¿Ya existe una línea con ese número o ese ICCID? Es la validación que hoy no existe en ningún
 * lado: nada impide capturar el mismo chip en dos equipos, y entonces dos rastreadores "tienen"
 * la misma línea.
 */
export async function buscarLineasSimilares(
  datos: { numero?: string; iccid?: string },
  excluirId?: string,
): Promise<LineaSim[]> {
  const numero = soloDigitos(datos.numero);
  const iccid = soloDigitos(datos.iccid);
  const consultas = [];
  if (numero) consultas.push(query(collection(db, COLLECTIONS.LINEAS_SIM), where("numero", "==", numero)));
  if (iccid) consultas.push(query(collection(db, COLLECTIONS.LINEAS_SIM), where("iccid", "==", iccid)));
  if (consultas.length === 0) return [];

  const resultados = await Promise.all(consultas.map((q) => getDocs(q)));
  const porId = new Map<string, LineaSim>();
  resultados.forEach((snap) =>
    snap.docs.forEach((d) => {
      if (d.id === excluirId) return;
      porId.set(d.id, { id: d.id, ...(d.data() as Omit<LineaSim, "id">) });
    }),
  );
  return [...porId.values()];
}

export async function crearLineaSim(data: LineaSimFormData): Promise<string> {
  const nueva: Omit<LineaSim, "id"> = {
    numero: soloDigitos(data.numero),
    iccid: soloDigitos(data.iccid) || undefined,
    carrier: data.carrier,
    estatus: "EN_STOCK",
    gpsId: null,
    costoMensual: data.costoMensual,
    notas: data.notas?.trim() || undefined,
    fechaAlta: serverTimestamp() as never,
  };
  const ref = await addDoc(collection(db, COLLECTIONS.LINEAS_SIM), nueva);
  return ref.id;
}

/** Edita los datos de la línea. NO toca `estatus` ni `gpsId`: eso se mueve con asignar/liberar. */
export async function actualizarLineaSim(id: string, data: LineaSimFormData): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.LINEAS_SIM, id), {
    numero: soloDigitos(data.numero),
    iccid: soloDigitos(data.iccid) || null,
    carrier: data.carrier,
    costoMensual: data.costoMensual ?? null,
    notas: data.notas?.trim() || null,
  });
}

/** Suspender o reactivar una línea que NO está puesta en ningún equipo. */
export async function cambiarEstatusSim(id: string, estatus: EstatusSim): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.LINEAS_SIM, id), { estatus });
}

export async function eliminarLineaSim(linea: LineaSim): Promise<void> {
  if (linea.gpsId) {
    throw new Error("Esta línea está puesta en un GPS. Libérala antes de eliminarla.");
  }
  await deleteDoc(doc(db, COLLECTIONS.LINEAS_SIM, linea.id));
}

/**
 * Poner una línea en un GPS. Los dos documentos quedan de acuerdo o no cambia ninguno.
 *
 * Se revisa dentro de la transacción —no antes— que la línea siga libre y que el equipo no traiga
 * ya otra: entre que se pinta la lista y se pulsa el botón, alguien más pudo haberla asignado.
 */
export async function asignarSimAGps(simId: string, gpsId: string): Promise<void> {
  const simRef = doc(db, COLLECTIONS.LINEAS_SIM, simId);
  const gpsRef = doc(db, COLLECTIONS.DISPOSITIVOS_GPS, gpsId);

  await runTransaction(db, async (tx) => {
    const simSnap = await tx.get(simRef);
    const gpsSnap = await tx.get(gpsRef);
    if (!simSnap.exists()) throw new Error("La línea ya no existe.");
    if (!gpsSnap.exists()) throw new Error("El dispositivo GPS ya no existe.");

    const sim = simSnap.data() as LineaSim;
    const gps = gpsSnap.data() as DispositivoGps;
    if (sim.gpsId) throw new Error("Esa línea ya está puesta en otro equipo. Libérala primero.");
    if (sim.estatus === "BAJA") throw new Error("Esa línea está dada de baja y no se puede asignar.");
    if (gps.simId) throw new Error("Ese GPS ya tiene una línea asignada. Quítasela antes de poner otra.");

    tx.update(simRef, { gpsId, estatus: "ASIGNADA" satisfies EstatusSim });
    // Los tres campos viejos se llenan también: hay pantallas y reportes que los leen, y dejarlos
    // vacíos habría hecho que un equipo con chip pareciera no tenerlo.
    tx.update(gpsRef, {
      simId,
      simCardNumero: sim.numero,
      simCarrier: sim.carrier,
      simIccid: sim.iccid ?? null,
    });
  });
}

/** Quitar la línea de un GPS. `destino` permite mandarla a stock o suspenderla de una vez. */
export async function liberarSimDeGps(simId: string, destino: EstatusSim = "EN_STOCK"): Promise<void> {
  const simRef = doc(db, COLLECTIONS.LINEAS_SIM, simId);

  await runTransaction(db, async (tx) => {
    const simSnap = await tx.get(simRef);
    if (!simSnap.exists()) throw new Error("La línea ya no existe.");
    const sim = simSnap.data() as LineaSim;

    if (sim.gpsId) {
      const gpsRef = doc(db, COLLECTIONS.DISPOSITIVOS_GPS, sim.gpsId);
      const gpsSnap = await tx.get(gpsRef);
      // Si el GPS ya no existe se libera la línea igual: lo contrario la dejaría atrapada para siempre.
      if (gpsSnap.exists()) {
        tx.update(gpsRef, { simId: null, simCardNumero: null, simCarrier: null, simIccid: null });
      }
    }
    tx.update(simRef, { gpsId: null, estatus: destino });
  });
}

export interface ResultadoImportacion {
  creadas: number;
  vinculadas: number;
  /** Números que aparecían en más de un equipo: se crean una vez y se avisa. */
  repetidos: string[];
  sinNumero: number;
}

/**
 * Importación única: crea las líneas a partir de lo ya capturado dentro de cada GPS.
 *
 * Es idempotente por diseño — se puede correr las veces que sea. Un GPS que ya tiene `simId` se
 * salta, y un número que ya existe como línea se reutiliza en vez de duplicarse. Nada se borra: los
 * tres campos originales del GPS se quedan donde están.
 */
export async function importarSimsDesdeGps(): Promise<ResultadoImportacion> {
  const [gpsSnap, simsSnap] = await Promise.all([
    getDocs(collection(db, COLLECTIONS.DISPOSITIVOS_GPS)),
    getDocs(collection(db, COLLECTIONS.LINEAS_SIM)),
  ]);

  const porNumero = new Map<string, string>();
  simsSnap.docs.forEach((d) => {
    const numero = (d.data() as LineaSim).numero;
    if (numero) porNumero.set(numero, d.id);
  });

  const resultado: ResultadoImportacion = { creadas: 0, vinculadas: 0, repetidos: [], sinNumero: 0 };

  // Un writeBatch de Firestore admite 500 operaciones. Cada GPS gasta hasta dos (crear la línea y
  // vincular el equipo), así que con ~250 equipos se pasaría del límite y el commit fallaría
  // entero. Se corta en 400 y se manda por partes.
  const TOPE_LOTE = 400;
  let lote = writeBatch(db);
  let pendientes = 0;

  const anotar = async () => {
    pendientes += 1;
    if (pendientes >= TOPE_LOTE) {
      await lote.commit();
      lote = writeBatch(db);
      pendientes = 0;
    }
  };

  for (const d of gpsSnap.docs) {
    const gps = { id: d.id, ...(d.data() as Omit<DispositivoGps, "id">) };
    if (gps.simId) continue;

    const numero = soloDigitos(gps.simCardNumero);
    if (!numero) {
      if (gps.simCardNumero) resultado.sinNumero += 1;
      continue;
    }

    let simId = porNumero.get(numero);
    if (simId) {
      // El mismo número en dos equipos: se reporta, porque físicamente es imposible.
      if (!resultado.repetidos.includes(numero)) resultado.repetidos.push(numero);
    } else {
      const nuevaRef = doc(collection(db, COLLECTIONS.LINEAS_SIM));
      lote.set(nuevaRef, {
        numero,
        iccid: soloDigitos(gps.simIccid) || null,
        carrier: gps.simCarrier ?? "Otro",
        estatus: gps.vehiculoId ? "ASIGNADA" : "EN_STOCK",
        gpsId: gps.id,
        fechaAlta: serverTimestamp(),
      });
      simId = nuevaRef.id;
      porNumero.set(numero, simId);
      resultado.creadas += 1;
      await anotar();
    }

    lote.update(doc(db, COLLECTIONS.DISPOSITIVOS_GPS, gps.id), { simId });
    resultado.vinculadas += 1;
    await anotar();
  }

  if (pendientes > 0) await lote.commit();
  return resultado;
}
