/**
 * Geocodificación de direcciones (Google Geocoding API) para el mapa de flota.
 *
 * OJO: esto NO es rastreo GPS en tiempo real — convierte la dirección de texto de un cliente
 * en coordenadas aproximadas (lat/lng) para poder mostrar un pin en el mapa. Es un punto de
 * partida razonable mientras KOTAN no tenga conectada una fuente de posición real de los
 * dispositivos GPS (ver PROJECT_SPEC.md sección 9.1 y la nota de la sesión 2026-08-25).
 */

export interface GeocodeResult {
  lat: number;
  lng: number;
}

/**
 * Geocodifica una dirección de texto a coordenadas. Sesga los resultados a México (region=mx)
 * ya que KOTAN opera en Comitán, Chiapas. Devuelve null si la dirección no se pudo resolver
 * (incompleta, ambigua, o la API no encontró coincidencias) — nunca lanza por eso, solo por
 * errores de red/configuración, para que el flujo de guardado del cliente no se bloquee.
 */
export async function geocodeDireccion(direccion: string): Promise<GeocodeResult | null> {
  const address = direccion.trim();
  if (!address) return null;

  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "AIzaSyDmhlM_tmtp_IRUuXlGinSXA-thHSaiuAM";
  if (!apiKey) {
    console.warn("VITE_GOOGLE_MAPS_API_KEY no está configurada; no se puede geocodificar.");
    return null;
  }

  const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
  url.searchParams.set("address", address);
  url.searchParams.set("region", "mx");
  url.searchParams.set("key", apiKey);

  const res = await fetch(url.toString());
  if (!res.ok) {
    throw new Error(`Geocoding API respondió ${res.status}`);
  }

  const data = await res.json();

  if (data.status === "ZERO_RESULTS") return null;
  if (data.status !== "OK") {
    // OVER_QUERY_LIMIT, REQUEST_DENIED (key sin permisos/restricciones), etc.
    throw new Error(`Geocoding API: ${data.status}${data.error_message ? ` — ${data.error_message}` : ""}`);
  }

  const location = data.results?.[0]?.geometry?.location;
  if (!location || typeof location.lat !== "number" || typeof location.lng !== "number") return null;

  return { lat: location.lat, lng: location.lng };
}
