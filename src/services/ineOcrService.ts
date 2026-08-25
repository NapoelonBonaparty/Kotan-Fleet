import { isValidCurp } from "@/utils/validators";
import { compressImageToDataUrl, type CompressedImage } from "@/utils/imageCompression";

/**
 * Lectura de credenciales INE/IFE a partir de una foto, usando Google Cloud Vision API
 * (TEXT_DETECTION + FACE_DETECTION) — misma VITE_GOOGLE_MAPS_API_KEY que ya habilita Vision para
 * la lectura de placas (ver plateOcrService.ts).
 *
 * Igual que con las placas: esto es un lector de apoyo, NUNCA una fuente de verdad. El formato de
 * la INE ha cambiado varias veces (INE vieja, INE nueva de credencial vertical, etc.) y Vision
 * regresa el texto suelto en el orden en que lo detecta, sin etiquetar campos — así que
 * `extraerCampos` es una heurística basada en las etiquetas que suele traer impresas la credencial
 * ("NOMBRE", "DOMICILIO", "FECHA DE NACIMIENTO"). SIEMPRE hay que mostrarle los campos sugeridos al
 * usuario para que los confirme o corrija antes de guardar — nunca se sobreescribe algo que la
 * persona ya haya escrito a mano (mismo criterio que decodeVin en vinService.ts).
 */

export interface CamposIneSugeridos {
  nombreCompleto?: string;
  direccion?: string;
  /** Solo se incluye si hace match con el formato de CURP (ver isValidCurp) — evita basura. */
  curp?: string;
  /** "YYYY-MM-DD", lista para un <input type="date">. */
  fechaNacimiento?: string;
}

export interface LecturaIne {
  /** Todo el texto que Vision detectó, sin procesar — útil para depurar cuando la heurística falla. */
  textoDetectado: string;
  campos: CamposIneSugeridos;
  /** Recorte cuadrado del rostro detectado, ya comprimido — null si Vision no encontró una cara clara. */
  fotoRostro: CompressedImage | null;
  /** La foto completa de la INE ya comprimida — reusar para guardarla como evidencia sin comprimir dos veces. */
  comprimida: CompressedImage;
}

interface VisionVertex {
  x?: number;
  y?: number;
}

const CURP_PATTERN = /[A-Z]{4}\d{6}[HM][A-Z]{5}[A-Z0-9]\d/;
const ETIQUETAS_FIN_BLOQUE = [/DOMICILIO/i, /CLAVE\s*DE\s*ELECTOR/i, /CURP/i, /FECHA\s*DE?\s*NAC/i, /SEXO/i, /A[ÑN]O\s*DE\s*REGISTRO/i, /VIGENCIA/i];

function limpiarLineas(texto: string): string[] {
  return texto
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

/** Junta las líneas que vienen después de `etiquetaInicio` hasta topar con cualquiera de `etiquetasFin`. */
function buscarBloque(lineas: string[], etiquetaInicio: RegExp, etiquetasFin: RegExp[]): string | undefined {
  const idx = lineas.findIndex((l) => etiquetaInicio.test(l));
  if (idx < 0) return undefined;
  const resto = lineas.slice(idx + 1);
  const finIdx = resto.findIndex((l) => etiquetasFin.some((re) => re.test(l)));
  const bloque = finIdx >= 0 ? resto.slice(0, finIdx) : resto.slice(0, 3);
  const texto = bloque.join(" ").replace(/\s+/g, " ").trim();
  return texto || undefined;
}

function buscarCurp(texto: string): string | undefined {
  const compacto = texto.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const match = compacto.match(CURP_PATTERN);
  return match && isValidCurp(match[0]) ? match[0] : undefined;
}

function buscarFechaNacimiento(lineas: string[]): string | undefined {
  const idx = lineas.findIndex((l) => /FECHA\s*DE?\s*NAC/i.test(l));
  const ventana = idx >= 0 ? lineas.slice(idx, idx + 3) : lineas;
  for (const linea of ventana) {
    const m = linea.match(/(\d{2})\/(\d{2})\/(\d{4})/);
    if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  }
  return undefined;
}

function extraerCampos(texto: string): CamposIneSugeridos {
  const lineas = limpiarLineas(texto);
  return {
    nombreCompleto: buscarBloque(lineas, /^NOMBRE$/i, ETIQUETAS_FIN_BLOQUE),
    direccion: buscarBloque(lineas, /^DOMICILIO$/i, ETIQUETAS_FIN_BLOQUE),
    curp: buscarCurp(texto),
    fechaNacimiento: buscarFechaNacimiento(lineas),
  };
}

function cargarImagenDesdeDataUrl(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("No se pudo procesar la imagen para recortar el rostro."));
    img.src = dataUrl;
  });
}

/**
 * Recorta un cuadrado centrado en el rostro detectado (con margen extra arriba para frente/cabello,
 * como una foto de perfil normal) y lo comprime a una miniatura pequeña — no reusa
 * compressImageToDataUrl porque esa apunta a ~700 KB para fotos grandes; aquí basta con unos KB.
 */
async function recortarRostro(dataUrlOrigen: string, vertices: VisionVertex[]): Promise<CompressedImage> {
  const img = await cargarImagenDesdeDataUrl(dataUrlOrigen);
  const xs = vertices.map((v) => v.x ?? 0);
  const ys = vertices.map((v) => v.y ?? 0);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const anchoBox = maxX - minX;
  const altoBox = maxY - minY;

  // Margen extra (más arriba, para frente/cabello, menos abajo) — se ve más como una foto de
  // perfil normal y no un recorte pegado a la cara.
  const cx = minX + anchoBox / 2;
  const cy = minY + altoBox * 0.4;
  const lado = Math.max(anchoBox, altoBox) * 1.7;
  const sx = Math.max(0, cx - lado / 2);
  const sy = Math.max(0, cy - lado / 2);
  const sw = Math.min(lado, img.naturalWidth - sx);
  const sh = Math.min(lado, img.naturalHeight - sy);

  const SALIDA = 320;
  const canvas = document.createElement("canvas");
  canvas.width = SALIDA;
  canvas.height = SALIDA;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Este navegador no puede procesar imágenes (falta soporte de canvas).");
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, SALIDA, SALIDA);

  const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
  const bytes = Math.ceil(((dataUrl.split(",")[1]?.length ?? 0) * 3) / 4);
  return { dataUrl, bytes, contentType: "image/jpeg", width: SALIDA, height: SALIDA };
}

export async function leerIneDesdeImagen(file: File): Promise<LecturaIne> {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "AIzaSyDmhlM_tmtp_IRUuXlGinSXA-thHSaiuAM";
  if (!apiKey) {
    throw new Error("VITE_GOOGLE_MAPS_API_KEY no está configurada; no se puede escanear la INE automáticamente.");
  }

  const comprimida = await compressImageToDataUrl(file);
  const base64 = comprimida.dataUrl.split(",")[1] ?? "";

  const res = await fetch(`https://vision.googleapis.com/v1/images:annotate?key=${encodeURIComponent(apiKey)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      requests: [{ image: { content: base64 }, features: [{ type: "TEXT_DETECTION" }, { type: "FACE_DETECTION" }] }],
    }),
  });

  if (!res.ok) throw new Error(`Vision API respondió ${res.status}`);

  const data = await res.json();
  const resultado = data?.responses?.[0];
  if (resultado?.error) throw new Error(resultado.error.message ?? "Vision API devolvió un error.");

  const textoDetectado: string = resultado?.textAnnotations?.[0]?.description ?? "";
  const campos = textoDetectado ? extraerCampos(textoDetectado) : {};

  const vertices: VisionVertex[] | undefined = resultado?.faceAnnotations?.[0]?.boundingPoly?.vertices;
  let fotoRostro: CompressedImage | null = null;
  if (vertices && vertices.length >= 2) {
    try {
      fotoRostro = await recortarRostro(comprimida.dataUrl, vertices);
    } catch (error) {
      // No bloquea el resto de la lectura — el texto/campos siguen siendo útiles sin la foto.
      console.warn("No se pudo recortar el rostro de la INE:", error);
    }
  }

  return { textoDetectado, campos, fotoRostro, comprimida };
}
