/**
 * Carga perezosa del script de Google Maps JavaScript API (una sola vez por sesión de página).
 * Usa la misma VITE_GOOGLE_MAPS_API_KEY ya provisionada para Geocoding.
 */

let cargaPromesa: Promise<void> | null = null;

export function loadGoogleMaps(): Promise<void> {
  if (cargaPromesa) return cargaPromesa;

  cargaPromesa = new Promise((resolve, reject) => {
    if (window.google?.maps) {
      resolve();
      return;
    }

    const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "AIzaSyDmhlM_tmtp_IRUuXlGinSXA-thHSaiuAM";
    if (!apiKey) {
      reject(new Error("VITE_GOOGLE_MAPS_API_KEY no está configurada."));
      return;
    }

    const callbackName = "__kotanFleetGoogleMapsReady";
    (window as unknown as Record<string, () => void>)[callbackName] = () => resolve();

    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&callback=${callbackName}&loading=async`;
    script.async = true;
    script.onerror = () => reject(new Error("No se pudo cargar el script de Google Maps."));
    document.head.appendChild(script);
  });

  return cargaPromesa;
}

/** Centro por defecto del mapa: Comitán de Domínguez, Chiapas (sede de KOTAN Seguridad Digital). */
export const CENTRO_COMITAN: google.maps.LatLngLiteral = { lat: 16.25, lng: -92.1333 };
