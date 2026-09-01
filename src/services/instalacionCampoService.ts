import { collection, doc, getDocs, query, serverTimestamp, updateDoc, where, writeBatch } from "firebase/firestore";

import { COLLECTIONS } from "@/lib/collections";
import { db } from "@/lib/firebase";
import { instalarGpsEnVehiculo } from "@/services/gpsService";
import type { DispositivoGps } from "@/types";

/**
 * Cerrar una instalación desde el campo, con o sin señal (paso 49).
 *
 * ── EL PROBLEMA QUE RESUELVE ──────────────────────────────────────────────────────────────────
 * `instalarGpsEnVehiculo` (gpsService) usa `runTransaction`, y las transacciones de Firestore
 * EXIGEN servidor: no se encolan, fallan de inmediato sin red. Y la transacción existe por una
 * razón que no se puede tirar — lee el GPS y el vehículo antes de escribir, y así impide que un
 * mismo equipo acabe asignado a dos unidades o que se pise un GPS ya instalado.
 *
 * ── LA SOLUCIÓN, SIN QUITAR NINGUNA VALIDACIÓN ────────────────────────────────────────────────
 * Se separa lo que el instalador HACE de lo que el sistema ENLAZA:
 *
 *  1. Su trabajo (observaciones, estado de la orden, el IMEI que puso, las fotos) se guarda con
 *     `updateDoc`/`writeBatch`, que SÍ se encolan: quedan en IndexedDB y suben solos al volver la
 *     red. El instalador termina y se va, tenga señal o no.
 *
 *  2. El enlace GPS↔vehículo intenta la transacción COMPLETA, con todos sus candados. Si no hay
 *     señal, no se fuerza nada: la orden queda marcada con `enlaceGpsPendiente` y el enlace se
 *     aplica —con la misma transacción y las mismas validaciones— en cuanto haya internet.
 *
 * O sea: cero validaciones eliminadas y cero trabajo perdido. Lo único que espera es el enlace,
 * que es justo lo que necesita servidor para ser seguro.
 */

export interface CierreInstalacion {
  ordenId: string;
  vehiculoId: string;
  /** Id del GPS que se instaló, si la orden lo incluye. */
  gpsId?: string | null;
  tecnicoId: string;
  observaciones?: string;
}

export interface ResultadoCierre {
  /** true si el enlace GPS↔vehículo quedó aplicado en el servidor. */
  enlaceAplicado: boolean;
  /** true si el trabajo quedó guardado pero el enlace espera señal. */
  enlacePendiente: boolean;
  /** Mensaje listo para enseñar, ya en español y sin jerga. */
  mensaje: string;
}

/** Un fallo por falta de red se distingue de un rechazo de reglas o de un candado de negocio. */
function esFalloDeRed(error: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  const codigo = (error as { code?: string })?.code ?? "";
  return codigo === "unavailable" || codigo === "deadline-exceeded";
}

export async function cerrarInstalacion(datos: CierreInstalacion): Promise<ResultadoCierre> {
  const ordenRef = doc(db, COLLECTIONS.MANTENIMIENTOS, datos.ordenId);

  // ── 1. El trabajo del instalador. Se encola: no espera servidor ────────────────────────────
  const trabajo = {
    estatus: "COMPLETADO" as const,
    fechaRealizada: serverTimestamp(),
    tecnicoId: datos.tecnicoId,
    observaciones: datos.observaciones?.trim() || undefined,
    gpsNuevoId: datos.gpsId ?? null,
  };

  if (!datos.gpsId) {
    // Servicio sin GPS de por medio (revisión, desmonte ya registrado): nada que enlazar.
    void updateDoc(ordenRef, trabajo).catch((e) => console.error("[KOTAN Fleet] Falló el cierre de la orden.", e));
    return {
      enlaceAplicado: false,
      enlacePendiente: false,
      mensaje: "Orden cerrada. Si estabas sin señal, sube sola cuando vuelva el internet.",
    };
  }

  // ── 2. El enlace GPS↔vehículo: con toda su transacción y sus candados ──────────────────────
  try {
    await instalarGpsEnVehiculo(datos.gpsId, datos.vehiculoId, datos.tecnicoId);
    void updateDoc(ordenRef, { ...trabajo, enlaceGpsPendiente: null }).catch((e) =>
      console.error("[KOTAN Fleet] Falló el cierre de la orden.", e),
    );
    return { enlaceAplicado: true, enlacePendiente: false, mensaje: "Instalación cerrada y GPS enlazado al vehículo." };
  } catch (error) {
    if (!esFalloDeRed(error)) {
      // NO es falta de red: es un candado real (el GPS ya no está en stock, el vehículo ya tiene
      // otro equipo). Eso tiene que llegarle a la persona tal cual, no disfrazarse de «pendiente».
      throw error;
    }
    // Sin señal: se guarda la intención y el trabajo. El enlace se aplicará al reconectar.
    void updateDoc(ordenRef, {
      ...trabajo,
      enlaceGpsPendiente: { gpsId: datos.gpsId, vehiculoId: datos.vehiculoId, tecnicoId: datos.tecnicoId },
    }).catch((e) => console.error("[KOTAN Fleet] Falló el cierre de la orden.", e));
    return {
      enlaceAplicado: false,
      enlacePendiente: true,
      mensaje: "Trabajo guardado en el teléfono. El GPS se enlaza al vehículo en cuanto haya internet.",
    };
  }
}

/**
 * Aplica los enlaces que quedaron pendientes por falta de señal. Se llama al recuperar la
 * conexión; si algo vuelve a fallar, se deja pendiente y se reintenta la próxima vez — nunca se
 * borra la intención por un intento fallido.
 */
export async function aplicarEnlacesPendientes(): Promise<number> {
  const q = query(collection(db, COLLECTIONS.MANTENIMIENTOS), where("enlaceGpsPendiente", "!=", null));
  const snap = await getDocs(q);
  let aplicados = 0;

  for (const documento of snap.docs) {
    const pendiente = (documento.data() as { enlaceGpsPendiente?: { gpsId: string; vehiculoId: string; tecnicoId: string } })
      .enlaceGpsPendiente;
    if (!pendiente?.gpsId || !pendiente.vehiculoId) continue;
    try {
      await instalarGpsEnVehiculo(pendiente.gpsId, pendiente.vehiculoId, pendiente.tecnicoId);
      await updateDoc(documento.ref, { enlaceGpsPendiente: null });
      aplicados += 1;
    } catch (error) {
      // Si el candado de negocio lo rechaza (alguien más movió ese GPS), se marca el motivo para
      // que la oficina lo vea, y se deja de reintentar en ciclo.
      if (!esFalloDeRed(error)) {
        await updateDoc(documento.ref, {
          enlaceGpsPendiente: null,
          observaciones: `⚠ El enlace del GPS no se pudo aplicar al recuperar la señal: ${(error as Error).message}`,
        }).catch(() => {});
      }
      console.error("[KOTAN Fleet] No se pudo aplicar un enlace pendiente.", error);
    }
  }
  return aplicados;
}

/** Los GPS en stock, para que el instalador elija por IMEI. Con caché offline responde sin red. */
export async function buscarGpsPorImei(imei: string): Promise<DispositivoGps | null> {
  const q = query(collection(db, COLLECTIONS.DISPOSITIVOS_GPS), where("imei", "==", imei.trim()));
  const snap = await getDocs(q);
  const encontrado = snap.docs[0];
  return encontrado ? ({ id: encontrado.id, ...(encontrado.data() as Omit<DispositivoGps, "id">) }) : null;
}

/** Completa datos del vehículo desde el campo. `updateDoc` se encola sin señal. */
export async function completarPerfilVehiculo(vehiculoId: string, campos: Record<string, unknown>): Promise<void> {
  const limpios = Object.fromEntries(Object.entries(campos).filter(([, v]) => v !== "" && v !== undefined));
  if (Object.keys(limpios).length === 0) return;
  const batch = writeBatch(db);
  batch.update(doc(db, COLLECTIONS.VEHICULOS, vehiculoId), limpios);
  // Igual que en evidenciaService: no se espera el servidor, la escritura local ya quedó.
  void batch.commit().catch((e) => console.error("[KOTAN Fleet] Falló completar el perfil del vehículo.", e));
}
