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

  /** Icono personalizado de un pin. Se agregó en el paso 51 para colorear los marcadores según el
   *  estado operativo del punto (con GPS / sin GPS / en taller) con un SVG en línea — cero
   *  peticiones extra a la red. Solo se declara lo que la app usa, como todo este archivo. */
  interface Icon {
    url: string;
    scaledSize?: Size;
    labelOrigin?: Point;
  }

  class Size {
    constructor(width: number, height: number);
  }

  class Point {
    constructor(x: number, y: number);
  }

  interface MarkerOptions {
    position: LatLngLiteral;
    map?: Map | null;
    title?: string;
    label?: string | MarkerLabel;
    icon?: string | Icon;
  }

  class Marker {
    constructor(opts?: MarkerOptions);
    setMap(map: Map | null): void;
    getPosition(): LatLngLiteral | undefined;
    addListener(eventName: string, handler: () => void): MapsEventListener;
    // Necesarios para actualizar un pin EN SITIO en vez de destruirlo y volver a crearlo en cada
    // snapshot de Firestore (ver PROJECT_SPEC §9.22).
    setPosition(latLng: LatLngLiteral): void;
    setTitle(title: string | null): void;
    setLabel(label: string | MarkerLabel | null): void;
    setIcon(icon: string | Icon | null): void;
  }

  interface MapsEventListener {
    remove(): void;
  }

  namespace event {
    /** Suelta los listeners de un objeto antes de tirarlo, para no dejar fugas. */
    function clearInstanceListeners(instance: object): void;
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
