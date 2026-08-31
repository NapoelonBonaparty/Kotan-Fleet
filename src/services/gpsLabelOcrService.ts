import { compressImageToDataUrl, type CompressedImage } from "@/utils/imageCompression";
import { MARCAS_GPS, type MarcaGPS } from "@/types";

/**
 * Lectura de la etiqueta de un GPS a partir de UNA foto.
 *
 * POR QUÉ: dar de alta un equipo obligaba a teclear IMEI, serie, marca y modelo mirando una etiqueta
 * grabada con láser, en letra de 2 mm, muchas veces con el equipo todavía en la mano y bajo el sol.
 * Un IMEI son quince dígitos: es el campo más fácil de equivocar de todo el sistema, y equivocarlo
 * significa un equipo que nunca reporta y nadie sabe por qué.
 *
 * CÓMO, en dos pasadas sobre la MISMA imagen:
 *
 *   1. Código de barras / QR (`html5-qrcode`, ya instalado). Es exacto y no cuesta nada. La etiqueta
 *      Teltonika trae dos QR —serie e IMEI— y las Coban/Concox suelen traer un CODE_128 con el IMEI.
 *   2. Texto, con Google Cloud Vision (misma VITE_GOOGLE_MAPS_API_KEY que placas e INE). Es lo que
 *      permite sacar además marca, modelo y serie, y lo que salva las etiquetas sin código.
 *
 * Si las dos pasadas dan un IMEI, gana el del código: un dígito mal leído en el texto pasa
 * desapercibido, mientras que un código de barras o no decodifica o decodifica bien.
 *
 * Esto es un lector de APOYO, nunca una fuente de verdad — mismo criterio que `ineOcrService` y
 * `decodeVin`. Quien da de alta ve lo que se detectó y lo confirma o lo corrige antes de guardar, y
 * jamás se pisa un campo que ya tenga algo escrito a mano.
 */

export interface CamposEtiquetaGps {
  imei?: string;
  numeroSerie?: string;
  marca?: MarcaGPS;
  modelo?: string;
}

export interface LecturaEtiquetaGps {
  /** Todo el texto que Vision detectó, sin procesar — para depurar cuando la heurística falle. */
  textoDetectado: string;
  campos: CamposEtiquetaGps;
  /** De dónde salió el IMEI. El código es exacto; el texto es una lectura y conviene revisarla. */
  origenImei: "codigo" | "texto" | null;
  comprimida: CompressedImage;
}

/** Dígito verificador de un IMEI (Luhn). Sirve para ELEGIR entre varios candidatos, no para rechazar:
 *  hay equipos cuya etiqueta trae un IMEI que no cierra, y no es asunto nuestro discutirlo. */
function pasaLuhn(imei: string): boolean {
  if (!/^\d{15}$/.test(imei)) return false;
  let suma = 0;
  for (let i = 0; i < 15; i++) {
    let d = Number(imei[14 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    suma += d;
  }
  return suma % 10 === 0;
}

function lineasDe(texto: string): string[] {
  return texto
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

/**
 * IMEI: quince dígitos seguidos. Se juntan todos los candidatos y se prefiere, en este orden, el que
 * está pegado a la palabra IMEI, luego el que cierra con Luhn, y si no, el primero.
 */
export function extraerImei(texto: string): string | undefined {
  const lineas = lineasDe(texto);
  const candidatos: string[] = [];
  const marcados: string[] = [];

  lineas.forEach((linea, i) => {
    // Los espacios dentro del número son cosa del OCR, no de la etiqueta.
    const sinEspacios = linea.replace(/(?<=\d)[ .-](?=\d)/g, "");
    const encontrados = sinEspacios.match(/\d{15}/g) ?? [];
    if (encontrados.length === 0) return;
    // «IMEI» puede venir en la misma línea o en la de arriba (así viene en las Teltonika).
    const etiquetado = /IMEI/i.test(linea) || (i > 0 && /IMEI/i.test(lineas[i - 1]));
    encontrados.forEach((n) => {
      candidatos.push(n);
      if (etiquetado) marcados.push(n);
    });
  });

  if (candidatos.length === 0) return undefined;
  return marcados.find(pasaLuhn) ?? marcados[0] ?? candidatos.find(pasaLuhn) ?? candidatos[0];
}

/** Número de serie: el token pegado a «S/N» o «SN», que según la marca va antes o después. */
export function extraerSerie(texto: string, imei?: string): string | undefined {
  const lineas = lineasDe(texto);
  const TOKEN = "[A-Z0-9][A-Z0-9-]{3,19}";

  for (let i = 0; i < lineas.length; i++) {
    const linea = lineas[i];
    if (!/\bS\s*\/?\s*N\b|N[ÚU]MERO\s+DE\s+SERIE/i.test(linea)) continue;

    // Teltonika imprime «1157933730 S/N»: el número va ANTES de la etiqueta.
    const antes = linea.match(new RegExp(`(${TOKEN})\\s*(?:S\\s*/?\\s*N)`, "i"));
    const despues = linea.match(new RegExp(`(?:S\\s*/?\\s*N)\\s*:?\\s*(${TOKEN})`, "i"));
    // Y si la etiqueta va sola en su renglón, el valor está en el siguiente.
    const siguiente = lineas[i + 1]?.match(new RegExp(`^(${TOKEN})$`, "i"));

    const serie = (antes?.[1] ?? despues?.[1] ?? siguiente?.[1])?.toUpperCase();
    if (serie && serie !== imei) return serie;
  }
  return undefined;
}

/** Marca: se busca cualquiera del catálogo dentro del texto. «Otro» no se propone nunca. */
export function extraerMarca(texto: string): MarcaGPS | undefined {
  const plano = texto.toUpperCase();
  return MARCAS_GPS.find((m) => m !== "Otro" && plano.includes(m.toUpperCase()));
}

/* Tokens con forma de modelo que NO lo son. El código postal de la dirección de Teltonika
   («LT-08105, Vilnius») calza igual de bien que «FMC130», así que hay que descartarlo a mano. */
const NO_ES_MODELO = /^(LT|ES|MX|US|EAC|UKCA|ANATEL|IP\d+)$|^\d/;
const PISTAS_DE_DIRECCION = /LITHUANIA|VILNIUS|STREET|\bST\.|ANATEL|WWW\.|@|SALTONI/i;

/** Modelo: primero lo que venga tras «Model:», que es lo confiable; si no, un token con esa forma. */
export function extraerModelo(texto: string, imei?: string, serie?: string): string | undefined {
  const lineas = lineasDe(texto);
  const FORMA = /^[A-Z]{2,6}[- ]?\d{2,5}[A-Z0-9-]{0,8}$/;

  const esModeloPlausible = (t: string) =>
    FORMA.test(t) && !NO_ES_MODELO.test(t) && t !== imei && t !== serie && t.replace(/\D/g, "").length < 15;

  // 1. «Model: FMC130-MCIB0» / «Modelo: TK-303G» — lo que la propia etiqueta declara.
  for (const linea of lineas) {
    const m = linea.match(/MODEL[O]?\s*:?\s*([A-Z0-9][A-Z0-9 -]{2,24})/i);
    const valor = m?.[1]?.trim().toUpperCase();
    if (valor && esModeloPlausible(valor.split(/\s{2,}/)[0])) return valor.split(/\s{2,}/)[0];
  }

  // 2. Un renglón que sea SOLO el modelo — el «FMC130» grande de la Teltonika.
  for (const linea of lineas) {
    const t = linea.trim().toUpperCase();
    if (esModeloPlausible(t)) return t;
  }

  // 3. Último recurso: cualquier token con esa forma, lejos de la dirección del fabricante.
  for (const linea of lineas) {
    if (PISTAS_DE_DIRECCION.test(linea)) continue;
    for (const t of linea.toUpperCase().split(/[\s,;()]+/)) {
      if (esModeloPlausible(t)) return t;
    }
  }
  return undefined;
}

/** Todo el análisis del texto, junto. Exportado aparte para poder probarlo sin llamar a Vision. */
export function extraerCamposEtiqueta(texto: string): CamposEtiquetaGps {
  const imei = extraerImei(texto);
  const numeroSerie = extraerSerie(texto, imei);
  const marca = extraerMarca(texto);
  const modelo = extraerModelo(texto, imei, numeroSerie);
  return { imei, numeroSerie, marca, modelo };
}

/** Pasada 1: el código de barras o QR de la propia foto. Gratis, sin conexión y exacto. */
async function leerCodigoDeLaFoto(file: File): Promise<string | null> {
  const contenedor = document.createElement("div");
  contenedor.style.display = "none";
  document.body.appendChild(contenedor);
  contenedor.id = `lector-etiqueta-${Date.now()}`;
  try {
    const { Html5Qrcode } = await import("html5-qrcode");
    const lector = new Html5Qrcode(contenedor.id, { verbose: false });
    // `scanFile` lanza cuando no encuentra nada: no encontrar código es normal, no es un error.
    return await lector.scanFile(file, false);
  } catch {
    return null;
  } finally {
    contenedor.remove();
  }
}

export async function leerEtiquetaGps(file: File): Promise<LecturaEtiquetaGps> {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  if (!apiKey) {
    throw new Error("VITE_GOOGLE_MAPS_API_KEY no está configurada; no se puede leer la etiqueta automáticamente.");
  }

  // La compresión va primero y se hace UNA vez: la misma imagen alimenta las dos pasadas.
  const comprimida = await compressImageToDataUrl(file);
  const base64 = comprimida.dataUrl.split(",")[1] ?? "";

  const [codigo, res] = await Promise.all([
    leerCodigoDeLaFoto(file),
    fetch(`https://vision.googleapis.com/v1/images:annotate?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requests: [{ image: { content: base64 }, features: [{ type: "TEXT_DETECTION" }] }],
      }),
    }),
  ]);

  if (!res.ok) throw new Error(`Vision API respondió ${res.status}`);
  const data = await res.json();
  const resultado = data?.responses?.[0];
  if (resultado?.error) throw new Error(resultado.error.message ?? "Vision API devolvió un error.");

  const textoDetectado: string = resultado?.textAnnotations?.[0]?.description ?? "";
  const campos = textoDetectado ? extraerCamposEtiqueta(textoDetectado) : {};

  // El código gana sobre el texto SOLO si de verdad parece un IMEI: los QR de Teltonika traen uno
  // con el número de serie, y ese no debe acabar en el campo del IMEI.
  const codigoLimpio = codigo?.replace(/\D/g, "") ?? "";
  const codigoEsImei = /^\d{15}$/.test(codigoLimpio);

  return {
    textoDetectado,
    campos: { ...campos, imei: codigoEsImei ? codigoLimpio : campos.imei },
    origenImei: codigoEsImei ? "codigo" : campos.imei ? "texto" : null,
    comprimida,
  };
}
