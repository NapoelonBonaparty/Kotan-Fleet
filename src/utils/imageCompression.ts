/**
 * Redimensiona y comprime una imagen en el navegador antes de guardarla como data URL en
 * Firestore. Un documento de Firestore tiene un límite DURO de 1 MiB — una foto de celular sin
 * comprimir (típicamente 3-8 MB) simplemente no cabe, sin importar cómo se escriba el código.
 * Esta es la forma de guardar fotos sin usar Firebase Storage: se reduce tamaño/calidad lo justo
 * para caber cómodamente, priorizando que la imagen siga siendo clara (se pueda reconocer el
 * vehículo o leer la INE).
 *
 * IMPORTANTE — cómo se mide el peso (corregido en la fase 2 del overhaul):
 * Firestore cuenta los BYTES DEL STRING que guarda, y lo que se guarda es el data URL en base64,
 * no la imagen binaria. Base64 infla 4/3: una imagen de 700,000 bytes reales ocupa 933,336 bytes
 * dentro del documento — el 89% del límite, no "margen amplio" como decía el comentario anterior.
 * Por eso el presupuesto de abajo se mide sobre la longitud del base64.
 */

export interface CompressedImage {
  dataUrl: string;
  /** Peso real de la imagen ya decodificada (lo que un humano llama "cuánto pesa la foto"). */
  bytes: number;
  /** Bytes que ocupa dentro del documento de Firestore = longitud del base64. Es el que importa. */
  bytesBase64: number;
  contentType: string;
  width: number;
  height: number;
}

const MAX_DIMENSION_INICIAL = 1280;
const CALIDAD_INICIAL = 0.75;
const CALIDAD_MINIMA = 0.4;

/** Límite duro de Firestore por documento. */
export const LIMITE_DOCUMENTO_FIRESTORE = 1_048_576;
/**
 * Presupuesto medido EN BASE64 (ver nota de arriba). 700,000 base64 ≈ 525 KB de imagen real y
 * deja ~33% de margen para el resto de los campos del documento y para el overhead de Firestore.
 */
const PRESUPUESTO_BASE64 = 700_000;
/** Guardarraíl: no intentar procesar archivos absurdamente grandes (probablemente no es una foto normal). */
const TAMANIO_MAXIMO_ARCHIVO = 20_000_000;

/** Miniatura del avatar del cliente: se muestra a 36 px en la tabla, 96 px cubre pantallas retina. */
export const MINIATURA_AVATAR = { lado: 96, calidad: 0.72 } as const;
/** Miniatura de una evidencia: se muestra a 64 px en la galería, 192 px cubre hasta 3x. */
export const MINIATURA_EVIDENCIA = { lado: 192, calidad: 0.72 } as const;

/**
 * Foto de un consumible. Vive DENTRO del documento del artículo porque la rejilla la necesita
 * para pintarse — es justo lo contrario del caso del cliente, donde la foto se sacó del documento
 * porque la lista no la usaba (fase 2).
 *
 * 128 px es el compromiso: se ve bien en la tarjeta hasta en pantallas retina y pesa ~5 KB en
 * base64. Un almacén realista tiene entre 20 y 60 artículos, así que el catálogo completo se
 * queda en unos cientos de KB. No se guarda el original: la foto de un cable es para RECONOCERLO,
 * no para documentar nada.
 */
export const MINIATURA_ARTICULO = { lado: 128, calidad: 0.7 } as const;

function cargarImagen(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("No se pudo leer la imagen. ¿Es un archivo de imagen válido?"));
    };
    img.src = url;
  });
}

function cargarImagenDesdeDataUrl(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("No se pudo procesar la imagen."));
    img.src = dataUrl;
  });
}

/** Longitud del base64 = bytes que ocupa el campo dentro del documento de Firestore. */
export function bytesEnFirestore(dataUrl: string): number {
  return (dataUrl.split(",")[1] ?? "").length;
}

/** Peso real de la imagen decodificada. */
export function bytesReales(dataUrl: string): number {
  return Math.ceil((bytesEnFirestore(dataUrl) * 3) / 4);
}

function medir(dataUrl: string, width: number, height: number): CompressedImage {
  return {
    dataUrl,
    bytes: bytesReales(dataUrl),
    bytesBase64: bytesEnFirestore(dataUrl),
    contentType: "image/jpeg",
    width,
    height,
  };
}

/**
 * Devuelve el control al navegador entre intento e intento. Sin esto el bucle de compresión corre
 * entero en UNA sola tarea: ~100-200 ms en el caso normal y hasta ~900 ms si agota los ocho
 * intentos, con la pestaña congelada. El spinner es CSS, así que sigue girando y disimula el
 * bloqueo — se ve fluido y no responde a nada.
 */
function cederElHilo(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 0);
  });
}

function dibujarEnCanvas(img: HTMLImageElement, width: number, height: number, calidad: number): string {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Este navegador no puede procesar imágenes (falta soporte de canvas).");
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL("image/jpeg", calidad);
}

export async function compressImageToDataUrl(file: File): Promise<CompressedImage> {
  if (file.size > TAMANIO_MAXIMO_ARCHIVO) {
    throw new Error("La imagen es demasiado grande (máximo 20 MB). Intenta con otra foto.");
  }

  const img = await cargarImagen(file);
  let maxDim = MAX_DIMENSION_INICIAL;
  let calidad = CALIDAD_INICIAL;
  let ultimoResultado: CompressedImage | null = null;

  for (let intento = 0; intento < 8; intento++) {
    const escala = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.max(1, Math.round(img.naturalWidth * escala));
    const height = Math.max(1, Math.round(img.naturalHeight * escala));

    ultimoResultado = medir(dibujarEnCanvas(img, width, height, calidad), width, height);
    if (ultimoResultado.bytesBase64 <= PRESUPUESTO_BASE64) return ultimoResultado;

    if (calidad > CALIDAD_MINIMA) {
      calidad = Math.max(CALIDAD_MINIMA, calidad - 0.15);
    } else {
      maxDim = Math.round(maxDim * 0.8);
    }

    // Un respiro entre intentos: la interfaz sigue respondiendo mientras se comprime.
    await cederElHilo();
  }

  // Antes esta salida devolvía la imagen aunque siguiera por encima del presupuesto, y el error
  // aparecía después como un fallo críptico de Firestore al escribir. Ahora: si todavía cabe en el
  // documento se devuelve (el presupuesto es conservador), y si no cabe se falla aquí, con un
  // mensaje que la persona puede entender y accionar.
  if (ultimoResultado && ultimoResultado.bytesBase64 < LIMITE_DOCUMENTO_FIRESTORE * 0.95) return ultimoResultado;
  throw new Error("No se pudo comprimir la imagen lo suficiente para guardarla. Intenta con una foto más pequeña o recórtala.");
}

/**
 * Genera una miniatura cuadrada (recorte centrado) a partir de un data URL ya existente.
 * Se usa para que los listados no tengan que descargar la imagen completa: la miniatura vive en el
 * documento que lee la lista, y el original se carga solo cuando alguien lo abre.
 */
export async function generarMiniatura(
  dataUrlOrigen: string,
  { lado, calidad }: { lado: number; calidad: number },
): Promise<CompressedImage> {
  const img = await cargarImagenDesdeDataUrl(dataUrlOrigen);
  const ladoFuente = Math.min(img.naturalWidth, img.naturalHeight);
  const sx = (img.naturalWidth - ladoFuente) / 2;
  const sy = (img.naturalHeight - ladoFuente) / 2;

  const canvas = document.createElement("canvas");
  canvas.width = lado;
  canvas.height = lado;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Este navegador no puede procesar imágenes (falta soporte de canvas).");
  ctx.drawImage(img, sx, sy, ladoFuente, ladoFuente, 0, 0, lado, lado);

  return medir(canvas.toDataURL("image/jpeg", calidad), lado, lado);
}
