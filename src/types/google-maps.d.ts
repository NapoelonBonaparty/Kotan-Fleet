// Declaraciones mínimas para el subconjunto de la API de Google Maps JavaScript que usa
// KOTAN Fleet (Map, Marker, InfoWindow, LatLngBounds). Se escriben a mano en vez de instalar
// "@types/google.maps" para no agregar una dependencia nueva — el mismo criterio que se usó
// para los componentes de UI (ver src/components/ui). Ampliar si se necesita más superficie.

declare namespace google.maps {
  interface LatLngLiteral {
    lat: number;
    lng: number;
  }

  interface MapOptions {
    center?: LatLngLiteral;
    zoom?: number;
    mapId?: string;
    disableDefaultUI?: boolean;
    zoomControl?: boolean;
    streetViewControl?: boolean;
    mapTypeControl?: boolean;
    fullscreenControl?: boolean;
    gestureHandling?: string;
  }

  class Map {
    constructor(mapDiv: HTMLElement, opts?: MapOptions);
    setCenter(latLng: LatLngLiteral): void;
    setZoom(zoom: number): void;
    fitBounds(bounds: LatLngBounds, padding?: number): void;
  }

  class LatLngBounds {
    constructor();
    extend(point: LatLngLiteral): LatLngBounds;
    isEmpty(): boolean;
  }

  interface MarkerLabel {
    text: string;
    color?: string;
    fontSize?: string;
    fontWeight?: string;
  }

  interface MarkerOptions {
    position: LatLngLiteral;
    map?: Map | null;
    title?: string;
    label?: string | MarkerLabel;
  }

  class Marker {
    constructor(opts?: MarkerOptions);
    setMap(map: Map | null): void;
    getPosition(): LatLngLiteral | undefined;
    addListener(eventName: string, handler: () => void): MapsEventListener;
  }

  interface MapsEventListener {
    remove(): void;
  }

  interface InfoWindowOptions {
    content?: string | Element;
  }

  class InfoWindow {
    constructor(opts?: InfoWindowOptions);
    open(options: { map?: Map; anchor?: Marker }): void;
    close(): void;
    setContent(content: string | Element): void;
  }
}

interface Window {
  google?: { maps: typeof google.maps };
}
