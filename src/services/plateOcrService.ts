import { compressImageToDataUrl, type CompressedImage } from "@/utils/imageCompression";

/**
 * Lectura de placas vehiculares a partir de una foto, usando Google Cloud Vision API
 * (TEXT_DETECTION) — ya viene habilitada en la misma VITE_GOOGLE_MAPS_API_KEY provisionada para
 * Maps/Geocoding (ver PROJECT_SPEC.md sección 6).
 *
 * Las placas mexicanas no tienen un formato único (varía por estado y por año de emisión), así
 * que esto es un lector de apoyo, no una fuente de verdad: siempre hay que mostrarle al usuario
 * el resultado para que lo confirme o lo corrija antes de guardar.
 */
export interface LecturaPlaca {
  /** Todo el texto que Vision detectó en la imagen, sin procesar — útil para depurar. */
  textoDetectado: string;
  /** Mejor intento de identificar cuál de los textos detectados es la placa. null si no hay candidato razonable. */
  placaSugerida: string | null;
  /** La imagen ya comprimida (misma que se usó para el OCR) — reusar para guardarla como evidencia sin comprimir dos veces. */
  comprimida: CompressedImage;
}

/**
 * De todo el texto detectado en la foto, intenta adivinar cuál trozo es la placa: busca tokens
 * de 5-8 caracteres alfanuméricos (el rango típico de una placa mexicana) y prefiere el que
 * combine letras y números, ya que otros textos impresos en la placa (estado, municipio,
 * "MÉXICO", etc.) suelen ser solo letras.
 */
function extraerPlacaCandidata(texto: string): string | null {
  const limpio = texto
    .toUpperCase()
    .normalize("NFD")
    .replace(new RegExp("[\\u0300-\\u036f]", "g"), "") // quita acentos (diacríticos combinantes tras normalize NFD)
    .replace(/[^A-Z0-9\s-]/g, " ");

  const tokens = limpio.split(/\s+/).filter(Boolean).map((t) => t.replace(/-/g, ""));
  const candidatos = tokens.filter((t) => /^[A-Z0-9]{5,8}$/.test(t));
  if (candidatos.length > 0) {
    const conLetrasYNumeros = candidatos.find((t) => /[A-Z]/.test(t) && /\d/.test(t));
    return conLetrasYNumeros ?? candidatos[0];
  }

  // Respaldo: une todo el texto y busca un tramo alfanumérico del tamaño esperado.
  const unido = tokens.join("");
  const coincidencia = unido.match(/[A-Z0-9]{5,8}/);
  return coincidencia ? coincidencia[0] : null;
}

export async function leerPlacaDesdeImagen(file: File): Promise<LecturaPlaca> {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "AIzaSyDmhlM_tmtp_IRUuXlGinSXA-thHSaiuAM";
  if (!apiKey) {
    throw new Error("VITE_GOOGLE_MAPS_API_KEY no está configurada; no se puede leer la placa automáticamente.");
  }

  const comprimida = await compressImageToDataUrl(file);
  const base64 = comprimida.dataUrl.split(",")[1] ?? "";

  const res = await fetch(`https://vision.googleapis.com/v1/images:annotate?key=${encodeURIComponent(apiKey)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      requests: [{ image: { content: base64 }, features: [{ type: "TEXT_DETECTION" }] }],
    }),
  });

  if (!res.ok) throw new Error(`Vision API respondió ${res.status}`);

  const data = await res.json();
  const resultado = data?.responses?.[0];
  if (resultado?.error) throw new Error(resultado.error.message ?? "Vision API devolvió un error.");

  const textoDetectado: string = resultado?.textAnnotations?.[0]?.description ?? "";
  const placaSugerida = textoDetectado ? extraerPlacaCandidata(textoDetectado) : null;

  return { textoDetectado, placaSugerida, comprimida };
}
