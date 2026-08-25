import { isValidVin } from "@/utils/validators";

/**
 * Autocompletado a partir del VIN usando la API pública y gratuita del NHTSA (vPIC — Vehicle
 * Product Information Catalog, del gobierno de EE. UU., sin API key). Es la única base de datos
 * de decodificación de VIN abierta y sin costo disponible; como es una fuente estadounidense,
 * el resultado es "mejor esfuerzo": para vehículos vendidos originalmente en México puede venir
 * incompleto o con el nombre del modelo distinto al comercial local. Por eso el llamador nunca
 * debe tratar este resultado como definitivo — solo como sugerencia editable, y nunca debe
 * pisar datos que el usuario ya haya capturado.
 */
export interface VinDecodeResult {
  marca?: string;
  modelo?: string;
  anio?: number;
}

export async function decodeVin(vin: string): Promise<VinDecodeResult | null> {
  const value = vin.trim().toUpperCase();
  if (!isValidVin(value)) return null;

  try {
    const url = `https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${encodeURIComponent(value)}?format=json`;
    const res = await fetch(url);
    if (!res.ok) return null;

    const data = await res.json();
    const resultado = data?.Results?.[0];
    if (!resultado) return null;

    const marca = typeof resultado.Make === "string" && resultado.Make.trim() ? resultado.Make.trim() : undefined;
    const modelo = typeof resultado.Model === "string" && resultado.Model.trim() ? resultado.Model.trim() : undefined;
    const anioNum = Number(resultado.ModelYear);
    const anio = Number.isFinite(anioNum) && anioNum > 1980 ? anioNum : undefined;

    if (!marca && !modelo && !anio) return null;
    return { marca, modelo, anio };
  } catch (error) {
    // Best-effort: sin red, con CORS bloqueado, o con la API caída, simplemente no se autocompleta
    // nada — el usuario siempre puede seguir capturando el vehículo a mano.
    console.warn("No se pudo decodificar el VIN:", error);
    return null;
  }
}
