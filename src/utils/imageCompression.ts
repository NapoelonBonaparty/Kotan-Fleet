/**
 * Redimensiona y comprime una imagen en el navegador antes de guardarla como data URL en
 * Firestore. Un documento de Firestore tiene un límite DURO de 1 MiB — una foto de celular sin
 * comprimir (típicamente 3-8 MB) simplemente no cabe, sin importar cómo se escriba el código.
 * Esta es la forma de guardar fotos sin usar Firebase Storage (que requiere plan Blaze): se
 * reduce tamaño/calidad lo justo para caber cómodamente, priorizando que la imagen siga siendo
 * clara (se pueda reconocer el vehículo o leer la INE).
 */

export interface CompressedImage {
  dataUrl: string;
  bytes: number;
  contentType: string;
  width: number;
  height: number;
}

const MAX_DIMENSION_INICIAL = 1280;
const CALIDAD_INICIAL = 0.75;
const CALIDAD_MINIMA = 0.4;
/** Deja margen amplio bajo el límite de 1,048,576 bytes por documento de Firestore. */
const PRESUPUESTO_BYTES = 700_000;
/** Guardarraíl: no intentar procesar archivos absurdamente grandes (probablemente no es una foto normal). */
const TAMANIO_MAXIMO_ARCHIVO = 20_000_000;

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

function dataUrlBytes(dataUrl: string): number {
  const base64 = dataUrl.split(",")[1] ?? "";
  return Math.ceil((base64.length * 3) / 4);
}

export async function compressImageToDataUrl(file: File): Promise<CompressedImage> {
  if (file.size > TAMANIO_MAXIMO_ARCHIVO) {
    throw new Error("La imagen es demasiado grande (máximo 20 MB). Intenta con otra foto.");
  }

  const img = await cargarImagen(file);
  let maxDim = MAX_DIMENSION_INICIAL;
  let calidad = CALIDAD_INICIAL;
  let ultimoResultado: CompressedImage | null = null;

  for (let intento = 0; intento < 6; intento++) {
    const escala = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.max(1, Math.round(img.naturalWidth * escala));
    const height = Math.max(1, Math.round(img.naturalHeight * escala));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Este navegador no puede procesar imágenes (falta soporte de canvas).");
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL("image/jpeg", calidad);
    const bytes = dataUrlBytes(dataUrl);
    ultimoResultado = { dataUrl, bytes, contentType: "image/jpeg", width, height };

    if (bytes <= PRESUPUESTO_BYTES) return ultimoResultado;

    if (calidad > CALIDAD_MINIMA) {
      calidad = Math.max(CALIDAD_MINIMA, calidad - 0.15);
    } else {
      maxDim = Math.round(maxDim * 0.8);
    }
  }

  // No se alcanzó el presupuesto ideal tras varios intentos, pero se devuelve el último resultado
  // (ya en calidad/tamaño mínimos) en vez de fallar — en la práctica esto casi nunca ocurre con
  // fotos normales.
  if (ultimoResultado) return ultimoResultado;
  throw new Error("No se pudo comprimir la imagen.");
}
