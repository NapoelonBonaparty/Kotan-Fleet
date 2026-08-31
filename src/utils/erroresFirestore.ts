/**
 * Traducir un error de Firestore a algo que se pueda leer y, sobre todo, ACCIONAR.
 *
 * POR QUÉ EXISTE: la pestaña de Consumibles decía «No se pudo cargar el catálogo» y debajo pintaba
 * el estado vacío —«Todavía no hay consumibles dados de alta», con su botón para crear el primero—.
 * O sea que ante un problema de permisos la app afirmaba que la lista estaba vacía y ofrecía una
 * acción que también iba a fallar. Ese mensaje genérico costó una sesión de depuración.
 *
 * `permission-denied` casi siempre significa una sola cosa en este proyecto: las reglas de
 * `firestore.rules` están escritas pero no publicadas. Vale la pena decirlo con todas sus letras en
 * vez de dejar a quien lo usa adivinando si es su internet.
 */

interface ErrorConCodigo {
  code?: string;
  message?: string;
}

export function codigoFirestore(error: unknown): string | undefined {
  return (error as ErrorConCodigo | null)?.code;
}

/** true si el error es de reglas: lo que hay que arreglar está en la consola de Firebase, no aquí. */
export function esFaltaDePermisos(error: unknown): boolean {
  return codigoFirestore(error) === "permission-denied";
}

/**
 * Mensaje para mostrar. `que` describe lo que se intentaba, en minúsculas y sin punto
 * (ej. "cargar el catálogo de consumibles").
 */
export function mensajeErrorFirestore(error: unknown, que: string): string {
  switch (codigoFirestore(error)) {
    case "permission-denied":
      return `No tienes permiso para ${que}. Si la sección es nueva, casi siempre es que faltan publicar las reglas de seguridad en Firebase.`;
    case "unavailable":
    case "deadline-exceeded":
      return `No se pudo ${que}: no hay conexión con Firebase. Revisa tu internet e intenta de nuevo.`;
    case "failed-precondition":
      return `No se pudo ${que}: falta un índice en Firestore. El enlace para crearlo viene en la consola del navegador.`;
    case "unauthenticated":
      return `Tu sesión expiró. Vuelve a iniciar sesión para ${que}.`;
    default:
      return error instanceof Error && error.message ? error.message : `No se pudo ${que}.`;
  }
}
