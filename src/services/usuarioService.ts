import { deleteApp, initializeApp } from "firebase/app";
import { createUserWithEmailAndPassword, getAuth, sendPasswordResetEmail, signOut } from "firebase/auth";
import { collection, deleteField, doc, getDocs, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where, type Unsubscribe } from "firebase/firestore";

import { generarMiniatura, MINIATURA_AVATAR } from "@/utils/imageCompression";

import { auth, db, firebaseConfig } from "@/lib/firebase";
import { COLLECTIONS } from "@/lib/collections";
import type { ModuloApp, RolUsuario, Usuario } from "@/types";

/**
 * Trae todo el staff activo (cualquier rol) — se usa para el picker de "técnico responsable" en
 * Mantenimientos. No se restringe a rol TECNICO porque en una operación chica cualquier miembro
 * activo del equipo puede terminar haciendo una instalación o revisión en campo.
 *
 * Requiere que firestore.rules permita `allow read: if isStaff();` en /usuarios — antes solo
 * Admin o el propio usuario podían leer un documento de /usuarios, lo cual bloqueaba esta
 * consulta para Operador/Técnico.
 */
export async function listarStaffActivo(): Promise<Usuario[]> {
  const q = query(collection(db, COLLECTIONS.USUARIOS), where("activo", "==", true));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ uid: d.id, ...(d.data() as Omit<Usuario, "uid">) }));
}

/** Suscripción en tiempo real a TODAS las cuentas (activas e inactivas) — para la tabla de administración de Usuarios. */
export function subscribeUsuarios(onData: (usuarios: Usuario[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  const q = query(collection(db, COLLECTIONS.USUARIOS), orderBy("nombre"));
  return onSnapshot(q, (snap) => onData(snap.docs.map((d) => ({ uid: d.id, ...(d.data() as Omit<Usuario, "uid">) }))), onError);
}

function mensajeErrorAuth(error: unknown): string {
  const codigo = (error as { code?: string } | null)?.code;
  switch (codigo) {
    case "auth/email-already-in-use":
      return "Ya existe una cuenta con ese correo.";
    case "auth/invalid-email":
      return "El correo no tiene un formato válido.";
    case "auth/weak-password":
      return "La contraseña es muy débil — usa al menos 6 caracteres.";
    default:
      return "No se pudo crear la cuenta de acceso. Revisa tu conexión a Firebase e intenta de nuevo.";
  }
}

export interface NuevoUsuarioFormData {
  nombre: string;
  correo: string;
  password: string;
  rol: RolUsuario;
  modulosPermitidos: ModuloApp[];
}

/**
 * Da de alta una cuenta completa: crea la identidad en Firebase Auth y luego su perfil de
 * negocio en /usuarios/{uid} (nombre, rol, módulos permitidos).
 *
 * El paso de Auth es el delicado: `createUserWithEmailAndPassword` firma automáticamente como el
 * usuario recién creado en la instancia de Auth que se le pase. Si usáramos la app principal (la
 * sesión del Admin que está dando de alta a alguien), el Admin quedaría deslogueado a media
 * operación — un bug clásico de Firebase en apps que dan de alta usuarios desde el cliente. Por
 * eso se crea una app secundaria de Firebase, efímera y con nombre único, solo para esta llamada:
 * se usa su propia instancia de Auth (con su propia sesión/persistencia, aislada de la principal),
 * se cierra esa sesión y se destruye la app justo después. La sesión del Admin en la app
 * principal (`@/lib/firebase`) nunca se toca.
 *
 * Alternativa descartada: una Cloud Function con el Admin SDK (`admin.auth().createUser(...)`)
 * es el enfoque "correcto" en un backend real, pero Cloud Functions requiere el plan Blaze
 * (pago por uso) — este proyecto está deliberadamente en el plan Spark (gratuito, ver
 * PROJECT_SPEC.md sección 9.2), así que no es una opción hoy.
 */
export async function crearUsuarioCompleto(datos: NuevoUsuarioFormData): Promise<string> {
  const correo = datos.correo.trim();
  const nombreAppTemporal = `alta-usuario-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const appTemporal = initializeApp(firebaseConfig, nombreAppTemporal);
  let uid: string;
  try {
    const authTemporal = getAuth(appTemporal);
    try {
      const credencial = await createUserWithEmailAndPassword(authTemporal, correo, datos.password);
      uid = credencial.user.uid;
      await signOut(authTemporal);
    } catch (error) {
      console.error(error);
      throw new Error(mensajeErrorAuth(error));
    }
  } finally {
    await deleteApp(appTemporal);
  }

  try {
    const nuevo: Omit<Usuario, "uid"> = {
      nombre: datos.nombre.trim(),
      correo,
      rol: datos.rol,
      activo: true,
      modulosPermitidos: datos.modulosPermitidos,
      ultimoLogin: null,
    };
    await setDoc(doc(db, COLLECTIONS.USUARIOS, uid), nuevo);
  } catch (error) {
    console.error(error);
    // La cuenta de acceso (Auth) ya quedó creada aunque esto falle — no se puede "deshacer" desde
    // el cliente (borrar un usuario de Auth que no es la sesión activa requiere Admin SDK). Se
    // avisa con el correo para que el Admin pueda editar esta cuenta después y completar su perfil.
    throw new Error(
      `La cuenta de acceso para ${correo} se creó, pero no se pudo guardar su nombre/rol/módulos. Búscala en la lista e inténtalo de nuevo desde "Editar".`,
    );
  }
  return uid;
}

export interface EditarUsuarioFormData {
  nombre: string;
  rol: RolUsuario;
  modulosPermitidos: ModuloApp[];
  activo: boolean;
}

/**
 * Actualiza el perfil de una cuenta existente (nombre, rol, módulos permitidos, activo/inactivo).
 * No puede cambiar correo ni contraseña de otra persona — eso requiere el SDK de administración
 * (ver la nota en crearUsuarioCompleto). Para contraseña, usar enviarCorreoRestablecerPassword.
 */
export async function actualizarUsuarioPerfil(uid: string, datos: EditarUsuarioFormData): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.USUARIOS, uid), {
    nombre: datos.nombre.trim(),
    rol: datos.rol,
    modulosPermitidos: datos.modulosPermitidos,
    activo: datos.activo,
  });
}

/**
 * Guarda (o quita) la foto de perfil de una persona (paso 60).
 *
 * Recibe el data URL tal cual salió del archivo y aquí se reduce a 96×96 (~4 KB) antes de
 * escribir: subir la original de 3 MB a un documento que TODA la app tiene suscrito sería
 * castigar cada carga de pantalla por una foto que se ve a 36 px.
 *
 * `deleteField()` explícito al quitarla: con `ignoreUndefinedProperties` activo (ver
 * lib/firebase.ts) un `undefined` no borraría el campo, solo se omitiría del update — y la foto
 * vieja se quedaría ahí. Mismo cuidado que en `setFotoPerfilCliente`.
 */
export async function setFotoPerfilUsuario(uid: string, fotoDataUrl: string | null): Promise<void> {
  const ref = doc(db, COLLECTIONS.USUARIOS, uid);
  if (!fotoDataUrl) {
    await updateDoc(ref, { fotoPerfilThumbUrl: deleteField() });
    return;
  }
  const miniatura = await generarMiniatura(fotoDataUrl, MINIATURA_AVATAR);
  await updateDoc(ref, { fotoPerfilThumbUrl: miniatura.dataUrl });
}

/** Activa/desactiva una cuenta sin abrir el diálogo completo — para el botón rápido de la tabla. */
/**
 * Sella el último acceso de quien acaba de iniciar sesión.
 *
 * A propósito NO se espera ni se propaga el error: si falla —porque las reglas todavía no traen la
 * excepción de `ultimoLogin`, o porque no hay red— lo peor que pasa es que la columna muestre un
 * guion. Bloquear el inicio de sesión por un dato informativo sería mucho peor.
 */
export function sellarUltimoLogin(uid: string): void {
  updateDoc(doc(db, COLLECTIONS.USUARIOS, uid), { ultimoLogin: serverTimestamp() }).catch((error) => {
    console.warn("No se pudo registrar el último acceso:", error);
  });
}

export async function setActivoUsuario(uid: string, activo: boolean): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.USUARIOS, uid), { activo });
}

/**
 * Envía el correo estándar de Firebase para que la persona establezca su propia contraseña —
 * tanto para la primera vez (en vez de que el Admin capture una temporal) como para restablecerla
 * si la olvidó. No requiere que el Admin conozca ni maneje la contraseña de nadie.
 */
export async function enviarCorreoRestablecerPassword(correo: string): Promise<void> {
  await sendPasswordResetEmail(auth, correo.trim());
}
