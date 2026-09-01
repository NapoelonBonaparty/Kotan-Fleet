import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
  type Timestamp,
  type Unsubscribe,
} from "firebase/firestore";

import { db, esPermisoDenegado } from "@/lib/firebase";
import { compressImageToDataUrl, generarMiniatura, MINIATURA_EVIDENCIA, type CompressedImage } from "@/utils/imageCompression";
import type { Evidencia, TipoEvidencia } from "@/types";

/**
 * Servicio genérico para la subcolección "evidencias" bajo cualquier documento padre
 * (clientes/{id}/evidencias, vehiculos/{id}/evidencias). Guarda la imagen ya comprimida como data
 * URL — ver imageCompression.ts.
 *
 * FASE 2 DEL OVERHAUL — la imagen completa salió del documento que lee la galería:
 *   - `evidencias/{id}`                 → miniatura de 192x192 (~10 KB) + metadatos
 *   - `evidencias/{id}/original/imagen` → la imagen completa (hasta ~700 KB de base64)
 * La galería pinta cuadros de 64 px; con la forma vieja descargaba la imagen completa de cada
 * evidencia solo para eso. El original se pide ahora al ampliar, que es cuando de verdad se ve.
 * Ver types/evidencia.ts. Los documentos viejos con `dataUrl` adentro se siguen leyendo igual.
 */
/** Cuánto se le da al servidor para contestar antes de dar por buena la escritura local. Con red
 *  contesta muchísimo antes; sin red, este es el tiempo que la interfaz espera de más. */
const MS_ESPERA_SERVIDOR = 1200;

const SUB_ORIGINAL = "original";
const DOC_IMAGEN = "imagen";

function evidenciasRef(parentCollection: string, parentId: string) {
  return collection(db, parentCollection, parentId, "evidencias");
}

function evidenciaRef(parentCollection: string, parentId: string, evidenciaId: string) {
  return doc(db, parentCollection, parentId, "evidencias", evidenciaId);
}

export function subscribeEvidencias(
  parentCollection: string,
  parentId: string,
  onData: (evidencias: Evidencia[]) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  const q = query(evidenciasRef(parentCollection, parentId), orderBy("fechaSubida", "desc"));
  return onSnapshot(q, (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Evidencia, "id">) }))), onError);
}

async function guardarEvidencia(
  parentCollection: string,
  parentId: string,
  comprimida: CompressedImage,
  tipo: TipoEvidencia,
  opciones?: { nombre?: string; subidoPor?: string | null },
): Promise<void> {
  const miniatura = await generarMiniatura(comprimida.dataUrl, MINIATURA_EVIDENCIA);

  // El id se genera en el cliente para poder escribir el documento y su original en un solo batch:
  // así nunca queda una evidencia anunciando un original que no se escribió.
  const ref = doc(evidenciasRef(parentCollection, parentId));
  const metadatos = {
    tipo,
    nombre: opciones?.nombre || undefined,
    thumbDataUrl: miniatura.dataUrl,
    contentType: comprimida.contentType,
    tamanioBytes: comprimida.bytes,
    fechaSubida: serverTimestamp() as unknown as Timestamp,
    subidoPor: opciones?.subidoPor ?? null,
  };

  const batch = writeBatch(db);
  batch.set(ref, { ...metadatos, tieneOriginal: true });
  batch.set(doc(ref, SUB_ORIGINAL, DOC_IMAGEN), { dataUrl: comprimida.dataUrl, contentType: comprimida.contentType });

  /*
   * POR QUÉ ESTO NO ES `await batch.commit()` (paso 49):
   *
   * Firestore NO resuelve la promesa de una escritura hasta que el SERVIDOR la confirma. Sin
   * señal, la escritura sí se guarda —queda en IndexedDB y se sincroniza sola cuando vuelve la
   * red— pero la promesa se queda colgada indefinidamente. El instalador, que es justo quien
   * trabaja donde no hay cobertura, veía el botón girando para siempre y daba por perdida una
   * foto que en realidad ya estaba a salvo.
   *
   * La escritura LOCAL, en cambio, se aplica de inmediato: el listener de la galería dispara al
   * instante con `metadata.hasPendingWrites = true`. O sea que en cuanto `commit()` se llama, la
   * evidencia ya existe para todo efecto práctico.
   *
   * Así que se lanza el commit y NO se espera su confirmación para devolver el control: la
   * interfaz avanza a la velocidad del guardado local. Lo que sí se hace es enganchar el error
   * (sin esto, un fallo real quedaría como promesa rechazada sin dueño) y el camino alterno de
   * permisos, que antes vivía en el catch.
   */
  const confirmacion = batch.commit().catch(async (error: unknown) => {
    if (!esPermisoDenegado(error)) {
      console.error("[KOTAN Fleet] No se pudo guardar la evidencia en el servidor.", error);
      return;
    }
    // Las reglas de la subcolección `original` todavía no están publicadas: se guarda con la forma
    // vieja (imagen completa en el mismo documento) para no romper la subida. Sigue funcionando
    // todo; solo se pierde el ahorro de descarga hasta que se publiquen las reglas.
    console.warn("[KOTAN Fleet] Reglas de evidencias/{id}/original no publicadas: la imagen se guardó dentro del documento de la evidencia.");
    await setDoc(ref, { ...metadatos, dataUrl: comprimida.dataUrl, tieneOriginal: false }).catch((e) =>
      console.error("[KOTAN Fleet] Tampoco se pudo guardar con la forma anterior.", e),
    );
  });

  /*
   * CON señal queremos seguir esperando: si el servidor rechaza (reglas, cuota), la persona debe
   * enterarse en el momento, no después. SIN señal no hay a quién esperar. La carrera contra un
   * respiro corto resuelve las dos: con red, el servidor contesta en decenas de milisegundos y se
   * devuelve su resultado; sin red, se devuelve al vencer el respiro y el commit sigue su vida
   * en la cola de Firestore.
   */
  await Promise.race([confirmacion, new Promise((listo) => setTimeout(listo, MS_ESPERA_SERVIDOR))]);
}

export async function subirEvidencia(
  parentCollection: string,
  parentId: string,
  file: File,
  tipo: TipoEvidencia,
  opciones?: { nombre?: string; subidoPor?: string | null },
): Promise<void> {
  const comprimida = await compressImageToDataUrl(file);
  await guardarEvidencia(parentCollection, parentId, comprimida, tipo, opciones);
}

/**
 * Igual que subirEvidencia, pero recibe una imagen que ya fue comprimida previamente (ej. la
 * foto de una placa que ya se procesó para OCR) — evita comprimir la misma imagen dos veces.
 */
export async function subirEvidenciaComprimida(
  parentCollection: string,
  parentId: string,
  comprimida: CompressedImage,
  tipo: TipoEvidencia,
  opciones?: { nombre?: string; subidoPor?: string | null },
): Promise<void> {
  await guardarEvidencia(parentCollection, parentId, comprimida, tipo, opciones);
}

/**
 * Imagen completa de una evidencia, para el diálogo de ampliar. Cuesta UNA lectura y solo cuando
 * alguien abre la foto. En documentos legado la imagen ya viene en el propio documento y no se lee
 * nada.
 */
export async function obtenerOriginalEvidencia(
  parentCollection: string,
  parentId: string,
  evidencia: Evidencia,
): Promise<string | null> {
  if (evidencia.dataUrl) return evidencia.dataUrl;
  const snap = await getDoc(doc(evidenciaRef(parentCollection, parentId, evidencia.id), SUB_ORIGINAL, DOC_IMAGEN));
  if (!snap.exists()) return null;
  const dato = snap.data() as { dataUrl?: string };
  return dato.dataUrl ?? null;
}

export async function eliminarEvidencia(parentCollection: string, parentId: string, evidenciaId: string): Promise<void> {
  const ref = evidenciaRef(parentCollection, parentId, evidenciaId);
  // Firestore no borra subcolecciones en cascada. Se borra primero el original; si eso falla, se
  // borra igual la evidencia — dejar un original huérfano es preferible a un botón de eliminar que
  // no elimina.
  try {
    await deleteDoc(doc(ref, SUB_ORIGINAL, DOC_IMAGEN));
  } catch (error) {
    console.error("No se pudo borrar el original de la evidencia:", error);
  }
  await deleteDoc(ref);
}
