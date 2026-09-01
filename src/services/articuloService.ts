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
  type Unsubscribe,
} from "firebase/firestore";

import { db } from "@/lib/firebase";
import { COLLECTIONS } from "@/lib/collections";
import type { Articulo, MovimientoInventario, TipoMovimiento } from "@/types";

/**
 * Consumibles: el catálogo de artículos y su libro de movimientos.
 *
 * LA REGLA DE ORO DE ESTE ARCHIVO: `existencia` **nunca** se escribe sola. Cada cambio pasa por
 * `registrarMovimiento`, que dentro de una TRANSACCIÓN lee la existencia real, la recalcula y
 * escribe a la vez el movimiento y el artículo. Si dos personas descargan cable al mismo tiempo,
 * Firestore reintenta la transacción y ninguna lectura se pierde — que es exactamente el bug de
 * doble cobro que se corrigió en la fase 3, y no vale la pena repetirlo aquí.
 *
 * Consecuencia deliberada: no hay una función «poner la existencia en N». Un conteo físico se
 * captura como un movimiento de AJUSTE, y así queda dicho quién contó y cuándo.
 */

export interface ArticuloFormData {
  codigo?: string;
  nombre: string;
  categoria: Articulo["categoria"];
  unidad: Articulo["unidad"];
  minimo: number;
  ubicacion?: string;
  costoUnitario?: number;
  foto?: string | null;
}

/** Suscripción en tiempo real al catálogo, alfabético. */
export function subscribeArticulos(onData: (articulos: Articulo[]) => void, onError?: (e: unknown) => void): Unsubscribe {
  const q = query(collection(db, COLLECTIONS.ARTICULOS), orderBy("nombre"));
  return onSnapshot(q, (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Articulo, "id">) }))), onError);
}

/** ¿Ya existe un artículo con ese código de barras? Evita dar de alta dos veces la misma caja. */
export async function codigoArticuloExiste(codigo: string, exceptoId?: string): Promise<boolean> {
  const limpio = codigo.trim();
  if (!limpio) return false;
  const snap = await getDocs(query(collection(db, COLLECTIONS.ARTICULOS), where("codigo", "==", limpio)));
  return snap.docs.some((d) => d.id !== exceptoId);
}

export async function crearArticulo(data: ArticuloFormData, existenciaInicial: number, usuarioId: string | null): Promise<string> {
  const nuevo: Omit<Articulo, "id"> = {
    ...data,
    codigo: data.codigo?.trim() || undefined,
    nombre: data.nombre.trim(),
    existencia: 0,
    activo: true,
    fechaAlta: serverTimestamp() as never,
  };
  const ref = await addDoc(collection(db, COLLECTIONS.ARTICULOS), nuevo);

  // La existencia inicial entra como movimiento, no como campo: así el libro cuadra desde el día uno.
  if (existenciaInicial > 0) {
    await registrarMovimiento(ref.id, nuevo.nombre, "ENTRADA", existenciaInicial, "Alta del artículo", usuarioId);
  }
  return ref.id;
}

/** Edita la ficha del artículo. NO toca la existencia: para eso están los movimientos. */
export async function actualizarArticulo(id: string, data: ArticuloFormData): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.ARTICULOS, id), {
    ...data,
    codigo: data.codigo?.trim() || null,
    nombre: data.nombre.trim(),
    // `null` explícito y no `undefined`: es lo que permite QUITAR una foto ya guardada, porque
    // Firestore está configurado con ignoreUndefinedProperties y omitiría el campo.
    foto: data.foto ?? null,
  });
}

/** Baja lógica: el artículo desaparece de la lista pero su historial sigue en pie. */
export async function desactivarArticulo(id: string, activo: boolean): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.ARTICULOS, id), { activo });
}

/** Borrado real. Solo se permite si el artículo nunca tuvo movimientos. */
export async function eliminarArticulo(id: string): Promise<void> {
  const movs = await getDocs(query(collection(db, COLLECTIONS.MOVIMIENTOS_INVENTARIO), where("articuloId", "==", id)));
  if (!movs.empty) {
    throw new Error(
      `Este artículo ya tiene ${movs.size} movimiento(s) registrados y su historial no se puede borrar. Dalo de baja en lugar de eliminarlo.`,
    );
  }
  await deleteDoc(doc(db, COLLECTIONS.ARTICULOS, id));
}

/**
 * El único camino para que cambie una existencia.
 *
 * ENTRADA suma, SALIDA resta, AJUSTE fija la cantidad contada. `cantidad` siempre positiva.
 * Una SALIDA que dejaría la existencia en negativo se rechaza: en un almacén real no se puede
 * sacar lo que no está, y dejarlo pasar convierte el inventario en adivinanza.
 */
export async function registrarMovimiento(
  articuloId: string,
  articuloNombre: string,
  tipo: TipoMovimiento,
  cantidad: number,
  motivo: string | undefined,
  usuarioId: string | null,
): Promise<number> {
  if (!Number.isFinite(cantidad) || cantidad < 0) throw new Error("La cantidad debe ser un número mayor o igual a cero.");
  if (tipo !== "AJUSTE" && cantidad === 0) throw new Error("La cantidad debe ser mayor que cero.");

  const refArticulo = doc(db, COLLECTIONS.ARTICULOS, articuloId);

  return runTransaction(db, async (tx) => {
    const snap = await tx.get(refArticulo);
    if (!snap.exists()) throw new Error("El artículo ya no existe.");

    const actual = (snap.data().existencia as number | undefined) ?? 0;
    const resultante = tipo === "ENTRADA" ? actual + cantidad : tipo === "SALIDA" ? actual - cantidad : cantidad;

    if (resultante < 0) {
      throw new Error(`No hay suficiente: quedan ${actual} y se intentan sacar ${cantidad}.`);
    }

    tx.update(refArticulo, { existencia: resultante });
    tx.set(doc(collection(db, COLLECTIONS.MOVIMIENTOS_INVENTARIO)), {
      articuloId,
      articuloNombre,
      tipo,
      cantidad,
      existenciaResultante: resultante,
      motivo: motivo?.trim() || null,
      usuarioId,
      fecha: serverTimestamp(),
    });
    return resultante;
  });
}

/** Historial de un artículo, del más reciente al más viejo. */
export function subscribeMovimientos(
  articuloId: string,
  onData: (movs: MovimientoInventario[]) => void,
  onError?: (e: unknown) => void,
): Unsubscribe {
  const q = query(collection(db, COLLECTIONS.MOVIMIENTOS_INVENTARIO), where("articuloId", "==", articuloId));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MovimientoInventario, "id">) }));
      // Se ordena en memoria para no exigir un índice compuesto por un historial que es corto.
      items.sort((a, b) => (b.fecha?.toMillis?.() ?? 0) - (a.fecha?.toMillis?.() ?? 0));
      onData(items);
    },
    onError,
  );
}
