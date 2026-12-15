import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from "firebase/firestore";

import { db } from "@/lib/firebase";
import { COLLECTIONS } from "@/lib/collections";
import { normalizePlaca } from "@/utils/validators";
import type { DispositivoGps, EstatusVehiculo, TipoEventoGPS, TipoVehiculo, Vehiculo } from "@/types";

export interface VehiculoFormData {
  placas: string;
  numeroEconomico?: string;
  marca: string;
  modelo: string;
  anio: number;
  color?: string;
  numeroSerieVin?: string;
  tipoVehiculo: TipoVehiculo;
  clienteId: string;
  estatus: EstatusVehiculo;
  kilometrajeActual?: number;
  cuotaMensual?: number;
  /** "YYYY-MM-DD" del input type="date", o vacío para usar fechaCreacion como referencia de cobro. */
  fechaInicioCobroStr?: string;
}

function fechaInicioCobroATimestamp(fechaStr?: string): Timestamp | null {
  if (!fechaStr) return null;
  // Mediodía local evita que la fecha "se corra" un día por la conversión a UTC (mismo patrón que mantenimientoService.ts).
  return Timestamp.fromDate(new Date(`${fechaStr}T12:00:00`));
}

/** LA consulta de vehículos — exportada para que useEstadoConexion vigile el mismo objeto y Firestore comparta el listener (regla del paso 53: la consulta se define UNA vez). */
export const CONSULTA_VEHICULOS = query(collection(db, COLLECTIONS.VEHICULOS), orderBy("placas"));

/** Suscripción en tiempo real a la colección "vehiculos". */
export function subscribeVehiculos(onData: (vehiculos: Vehiculo[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  return onSnapshot(
    CONSULTA_VEHICULOS,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Vehiculo, "id">) }))),
    onError,
  );
}

/** Valida que la placa no esté repetida (excluyendo el propio vehículo al editar). */
export async function placaExists(placas: string, excludeId?: string): Promise<boolean> {
  const normalizada = normalizePlaca(placas);
  const q = query(collection(db, COLLECTIONS.VEHICULOS), where("placas", "==", normalizada));
  const snap = await getDocs(q);
  return snap.docs.some((d) => d.id !== excludeId);
}

export async function crearVehiculo(data: VehiculoFormData): Promise<string> {
  const { fechaInicioCobroStr, ...resto } = data;
  const nuevo: Omit<Vehiculo, "id"> = {
    ...resto,
    placas: normalizePlaca(data.placas),
    gpsId: null,
    cuotaMensual: data.cuotaMensual || undefined,
    fechaInicioCobro: fechaInicioCobroATimestamp(fechaInicioCobroStr),
    fechaCreacion: serverTimestamp() as unknown as Timestamp,
  };
  const ref = await addDoc(collection(db, COLLECTIONS.VEHICULOS), nuevo);
  return ref.id;
}

/**
 * Actualiza los datos del vehículo. No toca "gpsId" — eso se maneja en gpsService.ts.
 *
 * Los opcionales vacíos llevan `deleteField()` explícito: con `ignoreUndefinedProperties` activo
 * (ver lib/firebase.ts) un `undefined` solo se omite del update y el valor viejo se queda. Así,
 * quitar la cuota decía «Vehículo actualizado.» y la unidad seguía facturando.
 */
export async function actualizarVehiculo(id: string, data: VehiculoFormData): Promise<void> {
  const { fechaInicioCobroStr, ...resto } = data;
  await updateDoc(doc(db, COLLECTIONS.VEHICULOS, id), {
    ...resto,
    placas: normalizePlaca(data.placas),
    numeroEconomico: data.numeroEconomico || deleteField(),
    color: data.color || deleteField(),
    numeroSerieVin: data.numeroSerieVin || deleteField(),
    kilometrajeActual: data.kilometrajeActual ?? deleteField(),
    cuotaMensual: data.cuotaMensual || deleteField(),
    fechaInicioCobro: fechaInicioCobroATimestamp(fechaInicioCobroStr),
  });
}

export async function setEstatusVehiculo(id: string, estatus: EstatusVehiculo): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.VEHICULOS, id), { estatus });
}

/**
 * Elimina un vehículo del sistema.
 * Si tenía un GPS asignado, libera el dispositivo de vuelta a 'EN_STOCK' y registra el evento en la bitácora.
 */
export async function eliminarVehiculo(vehiculo: Vehiculo): Promise<void> {
  const vehiculoRef = doc(db, COLLECTIONS.VEHICULOS, vehiculo.id);

  if (vehiculo.gpsId) {
    const gpsRef = doc(db, COLLECTIONS.DISPOSITIVOS_GPS, vehiculo.gpsId);
    const historialRef = doc(collection(db, COLLECTIONS.HISTORIAL_GPS_TRASPASOS));

    await runTransaction(db, async (tx) => {
      const gpsSnap = await tx.get(gpsRef);
      if (gpsSnap.exists()) {
        const gps = gpsSnap.data() as DispositivoGps;
        tx.update(gpsRef, {
          estatus: "EN_STOCK",
          vehiculoId: null,
          fechaInstalacion: null,
        });
        tx.set(historialRef, {
          gpsId: vehiculo.gpsId,
          imei: gps.imei,
          tipoEvento: "CAMBIO_GPS_DESMONTE" satisfies TipoEventoGPS,
          vehiculoAnteriorId: vehiculo.id,
          vehiculoNuevoId: null,
          tecnicoId: null,
          motivo: `Vehículo con placas ${vehiculo.placas} eliminado del sistema`,
          fechaEvento: serverTimestamp(),
        });
      }
      tx.delete(vehiculoRef);
    });
  } else {
    await deleteDoc(vehiculoRef);
  }
}
