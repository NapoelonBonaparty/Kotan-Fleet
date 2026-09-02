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
  Timestamp,
} from "firebase/firestore";

import { db } from "@/lib/firebase";
import { COLLECTIONS } from "@/lib/collections";
import type { DispositivoGps, EstatusGPS, HistorialGpsTraspaso, SimCarrier, TipoEventoGPS } from "@/types";

/** Consulta Firestore para saber si un IMEI ya existe en el inventario (valida duplicados). */
export async function imeiExists(imei: string, excludeGpsId?: string): Promise<boolean> {
  const q = query(collection(db, COLLECTIONS.DISPOSITIVOS_GPS), where("imei", "==", imei.trim()));
  const snap = await getDocs(q);
  if (snap.empty) return false;
  if (!excludeGpsId) return true;
  return snap.docs.some((d) => d.id !== excludeGpsId);
}


export interface NuevoIngresoGps {
  imei: string;
  marcaModelo: string;
}

/**
 * Registra un lote de dispositivos GPS nuevos como "EN_STOCK" en una sola escritura atómica.
 * Se asume que cada IMEI ya fue validado (formato + no duplicado) antes de llegar aquí.
 */
export async function registrarIngresoLote(items: NuevoIngresoGps[]): Promise<void> {
  if (items.length === 0) return;

  const batch = writeBatch(db);
  const colRef = collection(db, COLLECTIONS.DISPOSITIVOS_GPS);

  items.forEach((item) => {
    const ref = doc(colRef);
    // serverTimestamp() devuelve un "sentinel" de escritura, no un Timestamp real;
    // se resuelve a Timestamp cuando el documento se vuelve a leer desde Firestore.
    const nuevo: Omit<DispositivoGps, "id"> = {
      imei: item.imei,
      marcaModelo: item.marcaModelo,
      estatus: "EN_STOCK",
      vehiculoId: null,
      fechaIngreso: serverTimestamp() as unknown as Timestamp,
    };
    batch.set(ref, nuevo);
  });

  await batch.commit();
}

/** Suscripción en tiempo real a todo el inventario de GPS. */
export const CONSULTA_DISPOSITIVOS_GPS = query(collection(db, COLLECTIONS.DISPOSITIVOS_GPS), orderBy("fechaIngreso", "desc"));

export function subscribeDispositivosGps(onData: (dispositivos: DispositivoGps[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  return onSnapshot(
    CONSULTA_DISPOSITIVOS_GPS,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DispositivoGps, "id">) }))),
    onError,
  );
}

/** Trae los GPS actualmente "EN_STOCK", para pickers de asignación. */
export async function listarGpsEnStock(): Promise<DispositivoGps[]> {
  const q = query(collection(db, COLLECTIONS.DISPOSITIVOS_GPS), where("estatus", "==", "EN_STOCK"));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DispositivoGps, "id">) }));
}

/**
 * Instala un GPS (que debe estar EN_STOCK) en un vehículo que actualmente no tiene GPS.
 * Transaccional: lee ambos documentos, valida su estado, y escribe los tres cambios
 * (dispositivo, vehículo, historial) de forma atómica.
 */
export async function instalarGpsEnVehiculo(gpsId: string, vehiculoId: string, tecnicoId?: string | null): Promise<void> {
  const gpsRef = doc(db, COLLECTIONS.DISPOSITIVOS_GPS, gpsId);
  const vehiculoRef = doc(db, COLLECTIONS.VEHICULOS, vehiculoId);
  const historialRef = doc(collection(db, COLLECTIONS.HISTORIAL_GPS_TRASPASOS));

  await runTransaction(db, async (tx) => {
    const gpsSnap = await tx.get(gpsRef);
    const vehiculoSnap = await tx.get(vehiculoRef);
    if (!gpsSnap.exists()) throw new Error("El dispositivo GPS ya no existe.");
    if (!vehiculoSnap.exists()) throw new Error("El vehículo ya no existe.");

    const gps = gpsSnap.data() as DispositivoGps;
    const vehiculo = vehiculoSnap.data() as { gpsId: string | null };
    if (gps.estatus !== "EN_STOCK") throw new Error("Ese GPS ya no está disponible en stock.");
    if (vehiculo.gpsId) throw new Error("El vehículo ya tiene un GPS instalado. Quítalo antes de asignar otro.");

    tx.update(gpsRef, {
      estatus: "INSTALADO",
      vehiculoId,
      tecnicoResponsableId: tecnicoId ?? null,
      fechaInstalacion: serverTimestamp(),
    });
    tx.update(vehiculoRef, { gpsId });
    tx.set(historialRef, {
      gpsId,
      imei: gps.imei,
      tipoEvento: "INSTALACION" satisfies TipoEventoGPS,
      vehiculoAnteriorId: null,
      vehiculoNuevoId: vehiculoId,
      tecnicoId: tecnicoId ?? null,
      motivo: "",
      fechaEvento: serverTimestamp(),
    });
  });
}

/** Quita el GPS instalado en un vehículo y lo regresa a stock (o a reparación). */
export async function desinstalarGpsDeVehiculo(
  vehiculoId: string,
  opciones?: { motivo?: string; tecnicoId?: string | null; destino?: "EN_STOCK" | "EN_REPARACION" },
): Promise<void> {
  const vehiculoRef = doc(db, COLLECTIONS.VEHICULOS, vehiculoId);
  const historialRef = doc(collection(db, COLLECTIONS.HISTORIAL_GPS_TRASPASOS));

  await runTransaction(db, async (tx) => {
    const vehiculoSnap = await tx.get(vehiculoRef);
    if (!vehiculoSnap.exists()) throw new Error("El vehículo ya no existe.");
    const vehiculo = vehiculoSnap.data() as { gpsId: string | null };
    if (!vehiculo.gpsId) throw new Error("Este vehículo no tiene un GPS instalado.");

    const gpsRef = doc(db, COLLECTIONS.DISPOSITIVOS_GPS, vehiculo.gpsId);
    const gpsSnap = await tx.get(gpsRef);
    if (!gpsSnap.exists()) throw new Error("El GPS asociado ya no existe.");
    const gps = gpsSnap.data() as DispositivoGps;

    tx.update(gpsRef, {
      estatus: opciones?.destino ?? "EN_STOCK",
      vehiculoId: null,
      fechaInstalacion: null,
    });
    tx.update(vehiculoRef, { gpsId: null });
    tx.set(historialRef, {
      gpsId: vehiculo.gpsId,
      imei: gps.imei,
      tipoEvento: "CAMBIO_GPS_DESMONTE" satisfies TipoEventoGPS,
      vehiculoAnteriorId: vehiculoId,
      vehiculoNuevoId: null,
      tecnicoId: opciones?.tecnicoId ?? null,
      motivo: opciones?.motivo ?? "",
      fechaEvento: serverTimestamp(),
    });
  });
}

/**
 * Traspasa un GPS ya instalado directamente a otro vehículo. El vehículo destino no debe
 * tener ya otro GPS instalado (hay que quitarlo primero) — se valida dentro de la transacción.
 */
export async function traspasarGpsAVehiculo(
  gpsId: string,
  vehiculoDestinoId: string,
  opciones?: { motivo?: string; tecnicoId?: string | null },
): Promise<void> {
  const gpsRef = doc(db, COLLECTIONS.DISPOSITIVOS_GPS, gpsId);
  const destinoRef = doc(db, COLLECTIONS.VEHICULOS, vehiculoDestinoId);
  const historialRef = doc(collection(db, COLLECTIONS.HISTORIAL_GPS_TRASPASOS));

  await runTransaction(db, async (tx) => {
    const gpsSnap = await tx.get(gpsRef);
    const destinoSnap = await tx.get(destinoRef);
    if (!gpsSnap.exists()) throw new Error("El dispositivo GPS ya no existe.");
    if (!destinoSnap.exists()) throw new Error("El vehículo destino ya no existe.");

    const gps = gpsSnap.data() as DispositivoGps;
    const destino = destinoSnap.data() as { gpsId: string | null };
    if (gps.estatus !== "INSTALADO" || !gps.vehiculoId) throw new Error("Ese GPS no está instalado actualmente en un vehículo.");
    if (destino.gpsId) throw new Error("El vehículo destino ya tiene un GPS instalado. Quítalo primero.");

    const origenId = gps.vehiculoId;
    const origenRef = doc(db, COLLECTIONS.VEHICULOS, origenId);

    tx.update(origenRef, { gpsId: null });
    tx.update(destinoRef, { gpsId });
    tx.update(gpsRef, { vehiculoId: vehiculoDestinoId, fechaInstalacion: serverTimestamp() });
    tx.set(historialRef, {
      gpsId,
      imei: gps.imei,
      tipoEvento: "TRASPASO_VEHICULO" satisfies TipoEventoGPS,
      vehiculoAnteriorId: origenId,
      vehiculoNuevoId: vehiculoDestinoId,
      tecnicoId: opciones?.tecnicoId ?? null,
      motivo: opciones?.motivo ?? "",
      fechaEvento: serverTimestamp(),
    });
  });
}

/**
 * Cambia el GPS de un vehículo en UNA sola transacción: quita el que trae (mandándolo a stock o a
 * reparación) e instala uno que esté EN_STOCK. Todo o nada.
 *
 * POR QUÉ EXISTE (fase 3 del overhaul): Mantenimientos hacía esto en dos llamadas seguidas —
 * `desinstalarGpsDeVehiculo` y luego `instalarGpsEnVehiculo`— y el propio código admitía el hueco
 * en su mensaje de error: "Se quitó el GPS anterior, pero no se pudo instalar el nuevo… El vehículo
 * quedó sin GPS". Cada llamada era atómica por separado, pero la pareja no: si la segunda fallaba
 * (el GPS ya no estaba en stock, se cayó la red, otro técnico se adelantó), el vehículo se quedaba
 * sin rastreo y el inventario con un equipo suelto, sin forma de deshacerlo desde la interfaz.
 *
 * NOTA sobre `traspasarGpsAVehiculo`, que está justo arriba: resuelve un caso DISTINTO —el mismo
 * GPS pasando a otro vehículo—, no el de aquí, que es el mismo vehículo cambiando de GPS. Por eso
 * no se pudo simplemente reutilizar; esta función replica exactamente las mismas escrituras y
 * validaciones de instalar+desinstalar, solo que dentro de una transacción común.
 *
 * Deja DOS eventos en la bitácora, igual que antes: el desmonte y la instalación.
 */
export async function cambiarGpsDeVehiculo(
  vehiculoId: string,
  gpsNuevoId: string,
  opciones?: { motivo?: string; tecnicoId?: string | null; destinoGpsViejo?: "EN_STOCK" | "EN_REPARACION" },
): Promise<{ gpsAnteriorId: string }> {
  const vehiculoRef = doc(db, COLLECTIONS.VEHICULOS, vehiculoId);
  const gpsNuevoRef = doc(db, COLLECTIONS.DISPOSITIVOS_GPS, gpsNuevoId);
  const historialDesmonteRef = doc(collection(db, COLLECTIONS.HISTORIAL_GPS_TRASPASOS));
  const historialInstalacionRef = doc(collection(db, COLLECTIONS.HISTORIAL_GPS_TRASPASOS));

  return runTransaction(db, async (tx) => {
    // Firestore exige TODAS las lecturas antes de cualquier escritura.
    const vehiculoSnap = await tx.get(vehiculoRef);
    if (!vehiculoSnap.exists()) throw new Error("El vehículo ya no existe.");
    const vehiculo = vehiculoSnap.data() as { gpsId: string | null };
    if (!vehiculo.gpsId) throw new Error("Este vehículo no tiene un GPS instalado.");
    if (vehiculo.gpsId === gpsNuevoId) throw new Error("El GPS nuevo es el mismo que ya está instalado.");

    const gpsAnteriorRef = doc(db, COLLECTIONS.DISPOSITIVOS_GPS, vehiculo.gpsId);
    const gpsAnteriorSnap = await tx.get(gpsAnteriorRef);
    const gpsNuevoSnap = await tx.get(gpsNuevoRef);
    if (!gpsAnteriorSnap.exists()) throw new Error("El GPS que trae el vehículo ya no existe.");
    if (!gpsNuevoSnap.exists()) throw new Error("El dispositivo GPS nuevo ya no existe.");

    const gpsAnterior = gpsAnteriorSnap.data() as DispositivoGps;
    const gpsNuevo = gpsNuevoSnap.data() as DispositivoGps;
    if (gpsNuevo.estatus !== "EN_STOCK") throw new Error("Ese GPS ya no está disponible en stock.");

    tx.update(gpsAnteriorRef, {
      estatus: opciones?.destinoGpsViejo ?? "EN_STOCK",
      vehiculoId: null,
      fechaInstalacion: null,
    });
    tx.update(gpsNuevoRef, {
      estatus: "INSTALADO",
      vehiculoId,
      tecnicoResponsableId: opciones?.tecnicoId ?? null,
      fechaInstalacion: serverTimestamp(),
    });
    tx.update(vehiculoRef, { gpsId: gpsNuevoId });

    tx.set(historialDesmonteRef, {
      gpsId: gpsAnteriorRef.id,
      imei: gpsAnterior.imei,
      tipoEvento: "CAMBIO_GPS_DESMONTE" satisfies TipoEventoGPS,
      vehiculoAnteriorId: vehiculoId,
      vehiculoNuevoId: null,
      tecnicoId: opciones?.tecnicoId ?? null,
      motivo: opciones?.motivo ?? "",
      fechaEvento: serverTimestamp(),
    });
    tx.set(historialInstalacionRef, {
      gpsId: gpsNuevoId,
      imei: gpsNuevo.imei,
      tipoEvento: "INSTALACION" satisfies TipoEventoGPS,
      vehiculoAnteriorId: null,
      vehiculoNuevoId: vehiculoId,
      tecnicoId: opciones?.tecnicoId ?? null,
      motivo: opciones?.motivo ?? "",
      fechaEvento: serverTimestamp(),
    });

    return { gpsAnteriorId: gpsAnteriorRef.id };
  });
}

export interface DatosCrearGps {
  imei: string;
  marcaModelo: string;
  numeroSerie?: string;
  simCardNumero?: string;
  simCarrier?: SimCarrier;
  simIccid?: string;
  estatus?: EstatusGPS;
  tecnicoResponsableId?: string | null;
}

/** Registra un nuevo GPS de forma individual con datos completos. */
export async function crearDispositivoGps(datos: DatosCrearGps): Promise<string> {
  const colRef = collection(db, COLLECTIONS.DISPOSITIVOS_GPS);
  const nuevoDoc: Omit<DispositivoGps, "id"> = {
    imei: datos.imei.trim(),
    marcaModelo: datos.marcaModelo.trim(),
    numeroSerie: datos.numeroSerie?.trim() || undefined,
    simCardNumero: datos.simCardNumero?.trim() || undefined,
    simCarrier: datos.simCarrier || undefined,
    simIccid: datos.simIccid?.trim() || undefined,
    estatus: datos.estatus ?? "EN_STOCK",
    vehiculoId: null,
    tecnicoResponsableId: datos.tecnicoResponsableId ?? null,
    fechaIngreso: serverTimestamp() as unknown as Timestamp,
  };

  const docRef = await addDoc(colRef, nuevoDoc);

  // Registro en bitácora de historial
  await addDoc(collection(db, COLLECTIONS.HISTORIAL_GPS_TRASPASOS), {
    gpsId: docRef.id,
    imei: datos.imei.trim(),
    tipoEvento: "ALTA_INVENTARIO" satisfies TipoEventoGPS,
    vehiculoAnteriorId: null,
    vehiculoNuevoId: null,
    tecnicoId: datos.tecnicoResponsableId ?? null,
    motivo: "Alta individual en inventario",
    fechaEvento: serverTimestamp(),
  });

  return docRef.id;
}

/**
 * Marca que este equipo reportó posición ahora mismo (paso 59).
 *
 * Es una sola escritura, sin lecturas: el operador revisa la plataforma de rastreo, ve que la
 * unidad sí manda posición, y con un toque deja constancia aquí. Sirve tanto para sacarla del
 * reporte de «sin monitoreo» como para que ese reporte tenga sentido la próxima vez.
 *
 * Funciona sin conexión: `updateDoc` se encola en IndexedDB y sube al volver la señal.
 */
export async function marcarQueReporto(id: string, cuando?: Date): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.DISPOSITIVOS_GPS, id), {
    ultimaComunicacion: cuando ? Timestamp.fromDate(cuando) : serverTimestamp(),
  });
}

/** Actualiza los datos técnicos o identificadores de un GPS. */
export async function actualizarDispositivoGps(id: string, datos: Partial<Omit<DispositivoGps, "id">>): Promise<void> {
  const ref = doc(db, COLLECTIONS.DISPOSITIVOS_GPS, id);
  await updateDoc(ref, datos);
}

/** Cambia el estatus operativo de un GPS y genera su respectivo registro en la bitácora. */
export async function cambiarEstatusGps(
  id: string,
  imei: string,
  nuevoEstatus: EstatusGPS,
  opciones?: { motivo?: string; tecnicoId?: string | null }
): Promise<void> {
  const ref = doc(db, COLLECTIONS.DISPOSITIVOS_GPS, id);
  await updateDoc(ref, { estatus: nuevoEstatus });

  const tipoEvento: TipoEventoGPS = nuevoEstatus === "BAJA_DEFECTUOSO" ? "BAJA" : "CAMBIO_GPS_DESMONTE";

  await addDoc(collection(db, COLLECTIONS.HISTORIAL_GPS_TRASPASOS), {
    gpsId: id,
    imei,
    tipoEvento,
    vehiculoAnteriorId: null,
    vehiculoNuevoId: null,
    tecnicoId: opciones?.tecnicoId ?? null,
    motivo: opciones?.motivo ?? `Cambio de estatus a ${nuevoEstatus}`,
    fechaEvento: serverTimestamp(),
  });
}

/** Elimina un GPS del inventario (solo permitido si no está asignado a un vehículo). */
export async function eliminarDispositivoGps(gps: DispositivoGps): Promise<void> {
  if (gps.vehiculoId) {
    throw new Error("No se puede eliminar un GPS que está instalado en un vehículo. Desmóntalo primero.");
  }
  const ref = doc(db, COLLECTIONS.DISPOSITIVOS_GPS, gps.id);
  await deleteDoc(ref);
}

/** Suscripción en tiempo real a la bitácora de movimientos de un GPS en particular. */
export function subscribeHistorialGps(
  gpsId: string,
  onData: (historial: HistorialGpsTraspaso[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, COLLECTIONS.HISTORIAL_GPS_TRASPASOS),
    where("gpsId", "==", gpsId)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HistorialGpsTraspaso, "id">) }));
      // Ordenar cronológicamente descendente en cliente
      items.sort((a, b) => {
        const tA = a.fechaEvento?.toMillis?.() ?? 0;
        const tB = b.fechaEvento?.toMillis?.() ?? 0;
        return tB - tA;
      });
      onData(items);
    },
    onError
  );
}

