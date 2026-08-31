import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  where,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";

import { db, esPermisoDenegado } from "@/lib/firebase";
import { COLLECTIONS } from "@/lib/collections";
import { geocodeDireccion } from "@/services/geocodingService";
import { generarMiniatura, MINIATURA_AVATAR } from "@/utils/imageCompression";
import type { Cliente, EstatusCliente, TipoCliente } from "@/types";

/** Subcolección de un solo documento donde vive la foto de perfil completa. Ver types/cliente.ts. */
const SUB_PERFIL = "perfil";
const DOC_FOTO = "foto";

function fotoPerfilRef(clienteId: string) {
  return doc(db, COLLECTIONS.CLIENTES, clienteId, SUB_PERFIL, DOC_FOTO);
}

export interface ClienteFormData {
  nombreCompleto: string;
  empresaRazonSocial?: string;
  rfc?: string;
  telefono: string;
  correo?: string;
  direccion?: string;
  curp?: string;
  /** "YYYY-MM-DD" del input type="date", capturado a mano o autocompletado al escanear la INE. */
  fechaNacimientoStr?: string;
  tipoCliente: TipoCliente;
  estatus: EstatusCliente;
}

function fechaNacimientoATimestamp(fechaStr?: string): Timestamp | null {
  if (!fechaStr) return null;
  // Mediodía local evita que la fecha "se corra" un día por la conversión a UTC (mismo patrón que
  // fechaInicioCobroATimestamp en vehiculoService.ts / mantenimientoService.ts).
  return Timestamp.fromDate(new Date(`${fechaStr}T12:00:00`));
}

/** Suscripción en tiempo real a la colección "clientes", ordenada por nombre. */
export function subscribeClientes(onData: (clientes: Cliente[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  const q = query(collection(db, COLLECTIONS.CLIENTES), orderBy("nombreCompleto"));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Cliente, "id">) }))),
    onError,
  );
}

/**
 * Intenta geocodificar la dirección; si falla (o no hay API key/red), no bloquea el guardado
 * del cliente — solo se queda sin lat/lng y se marca geocodeFallido para reintentar después.
 *
 * `propagarErrores` distingue dos cosas que antes se confundían en una sola marca:
 *   - la dirección **no se pudo resolver** (ZERO_RESULTS) → es un fallo del dato, permanente
 *     hasta que alguien corrija la dirección → se marca `geocodeFallido`;
 *   - la **llamada** falló (sin red, cuota agotada, clave sin permisos) → no dice nada de la
 *     dirección. Marcarla como fallida era mentira, y hacía que el reintento masivo siguiera
 *     gastando llamadas contra direcciones perfectamente válidas.
 * Al guardar un cliente se sigue tragando todo (propagarErrores = false): que no se pueda
 * geocodificar jamás debe impedir dar de alta a alguien.
 */
async function resolverCoordenadas(
  direccion: string | undefined,
  opciones?: { propagarErrores?: boolean },
): Promise<Pick<Cliente, "lat" | "lng" | "geocodeFallido">> {
  if (!direccion?.trim()) return { geocodeFallido: false };
  try {
    const resultado = await geocodeDireccion(direccion);
    return resultado ? { lat: resultado.lat, lng: resultado.lng, geocodeFallido: false } : { geocodeFallido: true };
  } catch (error) {
    console.error("Error geocodificando dirección del cliente:", error);
    if (opciones?.propagarErrores) throw error;
    return { geocodeFallido: true };
  }
}

/**
 * Busca clientes que probablemente ya sean la misma persona, para no darla de alta dos veces.
 *
 * Criterio, a propósito distinto al de placas e IMEI: ahí un duplicado es imposible y se bloquea;
 * aquí no. Dos personas pueden compartir el teléfono de la casa o del negocio, así que esto NO
 * bloquea nada — solo lo pone enfrente para que quien captura decida. Se compara por teléfono (ya
 * normalizado, sin espacios ni guiones) y por CURP, que sí es de una sola persona.
 *
 * El nombre a propósito no se usa como criterio: los homónimos son comunes y avisar por nombre
 * generaría tanto ruido que la gente aprendería a ignorar el aviso, que es peor que no tenerlo.
 */
export async function buscarClientesSimilares(
  datos: { telefono?: string; curp?: string; correo?: string },
  excluirId?: string,
): Promise<Cliente[]> {
  const consultas = [];
  const telefono = datos.telefono?.replace(/[\s-]/g, "").trim();
  const curp = datos.curp?.trim().toUpperCase();
  // El correo se agregó en el paso 33: identifica a una persona tan bien como el teléfono y, desde
  // que hay sugerencias de dominio, se captura mucho más seguido. Se compara en minúsculas porque
  // así se guarda.
  const correo = datos.correo?.trim().toLowerCase();

  if (telefono) consultas.push(query(collection(db, COLLECTIONS.CLIENTES), where("telefono", "==", telefono)));
  if (curp) consultas.push(query(collection(db, COLLECTIONS.CLIENTES), where("curp", "==", curp)));
  if (correo) consultas.push(query(collection(db, COLLECTIONS.CLIENTES), where("correo", "==", correo)));
  if (consultas.length === 0) return [];

  try {
    const resultados = await Promise.all(consultas.map((q) => getDocs(q)));
    const porId = new Map<string, Cliente>();
    resultados.forEach((snap) =>
      snap.docs.forEach((d) => {
        if (d.id === excluirId) return;
        porId.set(d.id, { id: d.id, ...(d.data() as Omit<Cliente, "id">) });
      }),
    );
    return [...porId.values()];
  } catch (error) {
    // Que falle la búsqueda no puede impedir dar de alta a un cliente: se sigue de largo.
    console.error("No se pudo revisar si el cliente ya existe:", error);
    return [];
  }
}

export async function crearCliente(data: ClienteFormData): Promise<string> {
  const { fechaNacimientoStr, ...resto } = data;
  const coords = await resolverCoordenadas(data.direccion);
  const nuevo: Omit<Cliente, "id"> = {
    ...resto,
    ...coords,
    fechaNacimiento: fechaNacimientoATimestamp(fechaNacimientoStr),
    fechaCreacion: serverTimestamp() as unknown as Timestamp,
  };
  const ref = await addDoc(collection(db, COLLECTIONS.CLIENTES), nuevo);
  return ref.id;
}

export async function actualizarCliente(id: string, data: ClienteFormData, direccionCambio: boolean): Promise<void> {
  const { fechaNacimientoStr, ...resto } = data;
  const coords = direccionCambio ? await resolverCoordenadas(data.direccion) : {};
  await updateDoc(doc(db, COLLECTIONS.CLIENTES, id), {
    ...resto,
    ...coords,
    fechaNacimiento: fechaNacimientoATimestamp(fechaNacimientoStr),
  });
}

/**
 * Guarda (o borra, pasando null) el avatar del cliente — el recorte de rostro que sale de
 * escanear su INE (ver ineOcrService.ts). Separado de actualizarCliente porque se llama en un
 * momento distinto del flujo (justo después de escanear, no al enviar el formulario principal) —
 * mismo criterio que setEstatusCliente.
 *
 * FASE 2 DEL OVERHAUL — la foto ya no se guarda dentro del documento del cliente:
 *   - `clientes/{id}`              → miniatura de 96x96 (~4 KB) + `tieneFoto`
 *   - `clientes/{id}/perfil/foto`  → el recorte completo de 320x320 (~46 KB)
 * El motivo es que subscribeClientes escucha TODA la colección: con la forma vieja, 1,500 clientes
 * significaban ~70 MB descargados para pintar una tabla de avatares de 36 px. Con la miniatura son
 * ~6 MB, y el recorte completo se pide solo al abrir un expediente. Efecto secundario bienvenido:
 * el recorte del rostro (dato sensible sacado de la INE) queda en una subcolección que las reglas
 * restringen a oficina, mientras que el documento padre —que sí leen los técnicos— solo lleva la
 * miniatura.
 *
 * Las dos escrituras van en un batch para que no pueda quedar un `tieneFoto: true` sin foto.
 * Si las reglas de la subcolección todavía no están publicadas, se degrada a la forma vieja en vez
 * de romperle el flujo a la persona (ver el catch).
 */
export async function setFotoPerfilCliente(id: string, fotoPerfilDataUrl: string | null): Promise<void> {
  const clienteRef = doc(db, COLLECTIONS.CLIENTES, id);

  // deleteField() explícito para el caso null — con ignoreUndefinedProperties activo (ver
  // src/lib/firebase.ts), un simple `undefined` aquí no borraría el campo, solo se omitiría del
  // update y dejaría la foto vieja intacta.
  if (!fotoPerfilDataUrl) {
    const borrarDelPadre = {
      fotoPerfilDataUrl: deleteField(),
      fotoPerfilThumbUrl: deleteField(),
      tieneFoto: false,
    };
    try {
      const batch = writeBatch(db);
      batch.update(clienteRef, borrarDelPadre);
      batch.delete(fotoPerfilRef(id));
      await batch.commit();
    } catch (error) {
      if (!esPermisoDenegado(error)) throw error;
      await updateDoc(clienteRef, borrarDelPadre);
    }
    return;
  }

  const miniatura = await generarMiniatura(fotoPerfilDataUrl, MINIATURA_AVATAR);

  try {
    const batch = writeBatch(db);
    batch.update(clienteRef, {
      fotoPerfilThumbUrl: miniatura.dataUrl,
      tieneFoto: true,
      // Un cliente creado antes de la fase 2 se aligera solo la primera vez que se le guarda foto.
      fotoPerfilDataUrl: deleteField(),
    });
    batch.set(fotoPerfilRef(id), {
      dataUrl: fotoPerfilDataUrl,
      contentType: "image/jpeg",
      fechaActualizacion: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    if (!esPermisoDenegado(error)) throw error;
    // Las reglas de `clientes/{id}/perfil` todavía no están publicadas. Se guarda con la forma
    // vieja (todo en el documento del cliente) para que el flujo funcione igual; al publicar las
    // reglas, el siguiente guardado migra este cliente solo.
    console.warn("[KOTAN Fleet] Reglas de clientes/{id}/perfil no publicadas: la foto se guardó en el documento del cliente.");
    await updateDoc(clienteRef, {
      fotoPerfilDataUrl,
      fotoPerfilThumbUrl: miniatura.dataUrl,
      tieneFoto: true,
    });
  }
}

/**
 * Devuelve el recorte de rostro en tamaño completo (320x320) para las vistas que lo pintan grande
 * — hoy el avatar de 112 px del expediente. Cuesta UNA lectura de Firestore, y solo cuando alguien
 * abre ese expediente.
 *
 * Documentos legado: si la foto todavía vive en el documento del cliente se devuelve esa y no se
 * lee nada. La miniatura (`fotoPerfilThumbUrl`) sirve de relleno inmediato mientras esto resuelve.
 */
export async function obtenerFotoPerfilCliente(cliente: Pick<Cliente, "id" | "fotoPerfilDataUrl">): Promise<string | null> {
  if (cliente.fotoPerfilDataUrl) return cliente.fotoPerfilDataUrl;
  try {
    const snap = await getDoc(fotoPerfilRef(cliente.id));
    if (!snap.exists()) return null;
    const dato = snap.data() as { dataUrl?: string };
    return dato.dataUrl ?? null;
  } catch (error) {
    // No es fatal: la vista se queda con la miniatura.
    console.error("No se pudo cargar la foto de perfil del cliente:", error);
    return null;
  }
}

/** true si el cliente tiene foto, sirviendo tanto la forma nueva como la legado. */
export function clienteTieneFoto(cliente: Pick<Cliente, "tieneFoto" | "fotoPerfilDataUrl" | "fotoPerfilThumbUrl">): boolean {
  return cliente.tieneFoto ?? Boolean(cliente.fotoPerfilThumbUrl || cliente.fotoPerfilDataUrl);
}

/** La mejor imagen disponible SIN hacer lecturas extra: miniatura nueva o foto legado. */
export function avatarInmediato(cliente: Pick<Cliente, "fotoPerfilThumbUrl" | "fotoPerfilDataUrl">): string | undefined {
  return cliente.fotoPerfilThumbUrl ?? cliente.fotoPerfilDataUrl;
}

/** Reintenta geocodificar un cliente que quedó sin lat/lng (dirección incompleta, falla de red, etc). */
export async function reintentarGeocodificacion(cliente: Cliente): Promise<boolean> {
  if (!cliente.direccion?.trim()) return false;
  // Aquí sí se propaga: quien pidió el reintento necesita poder distinguir «esta dirección no
  // existe» de «se acabó la cuota», y en el segundo caso detener el lote en vez de seguir
  // gastando llamadas y escribiendo marcas de fallo que no son ciertas.
  const coords = await resolverCoordenadas(cliente.direccion, { propagarErrores: true });
  await updateDoc(doc(db, COLLECTIONS.CLIENTES, cliente.id), { ...coords });
  return !coords.geocodeFallido;
}

export async function setEstatusCliente(id: string, estatus: EstatusCliente): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.CLIENTES, id), { estatus });
}

/** Borra un cliente. Llamar solo cuando ya se confirmó que no tiene vehículos asociados. */
export async function eliminarCliente(id: string): Promise<void> {
  // Firestore NO borra subcolecciones en cascada: sin esto, la foto de perfil quedaría huérfana
  // ocupando espacio para siempre. Si falla (reglas viejas), se sigue con el borrado del cliente:
  // dejar un huérfano invisible es mucho menos grave que no poder borrar al cliente.
  try {
    await deleteDoc(fotoPerfilRef(id));
  } catch (error) {
    console.error("No se pudo borrar la foto de perfil del cliente:", error);
  }
  await deleteDoc(doc(db, COLLECTIONS.CLIENTES, id));
}
