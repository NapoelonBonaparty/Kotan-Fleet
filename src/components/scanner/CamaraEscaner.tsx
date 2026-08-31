import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, CameraOff, Flashlight, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** id del contenedor donde la librería inyecta el <video>. Uno solo: nunca hay dos abiertos. */
const ID_VISOR = "visor-camara-kotan";

/**
 * Ancho LÓGICO del visor, en píxeles de CSS.
 *
 * `html5-qrcode` decodifica dibujando el fotograma en un canvas del tamaño del elemento, medido en
 * píxeles de CSS. En un teléfono el diálogo mide ~380 px, así que el código de barras del IMEI
 * —que son ~210 módulos— quedaba a 1.5 px por módulo y **no se podía decodificar nunca**: la cámara
 * se veía encendida y no leía. (El QR sí, porque tiene muchos menos módulos: por eso el problema
 * pasa desapercibido si solo se prueba con QR.)
 *
 * Solución: el visor se maqueta a 1280 px de ancho —así el canvas de decodificación es de 1280 y
 * quedan ~6 px por módulo— y se encoge visualmente con `transform: scale()`, que NO cambia
 * `clientWidth`. La persona ve un recuadro del tamaño del diálogo; el decodificador ve HD.
 */
const ANCHO_LOGICO = 1280;

/**
 * Códigos que traen los equipos GPS y los chips: la etiqueta del IMEI suele ser CODE_128 y a veces
 * QR. Se limita la lista a propósito — cuantos menos formatos, más rápido y menos lecturas falsas.
 */
const FORMATOS = ["QR_CODE", "CODE_128", "CODE_39", "CODE_93", "ITF", "CODABAR", "EAN_13"] as const;

type Estado = "iniciando" | "leyendo" | "error";

interface CamaraEscanerProps {
  abierto: boolean;
  onOpenChange: (abierto: boolean) => void;
  /** Se llama con cada código leído. El diálogo NO se cierra: sigue leyendo uno tras otro. */
  onLeer: (codigo: string) => void | Promise<void>;
  titulo?: string;
  descripcion?: string;
}

/**
 * Lector de códigos con la cámara del celular.
 *
 * Por qué existe: hasta ahora el IMEI solo se podía capturar con pistola lectora USB o escribiéndolo
 * a mano. El técnico en campo trabaja con el teléfono en la mano, junto al vehículo — que es
 * justamente el escenario que el PROJECT_SPEC listaba como pendiente desde el paso 1.
 *
 * Dos decisiones que vale la pena conocer:
 *
 * 1. **`html5-qrcode` se carga con `import()` dinámico.** Pesa ~300 kB; meterla en el paquete
 *    inicial habría deshecho la mitad de lo que se ganó en la fase 9. Solo se descarga cuando
 *    alguien abre la cámara de verdad.
 * 2. **No se cierra al leer.** El flujo real es "recibí una caja de 20 equipos": cerrar y volver a
 *    abrir 20 veces sería peor que teclear. Lee en cadena, con antirrebote, y muestra la cuenta.
 */
export function CamaraEscaner({ abierto, onOpenChange, onLeer, titulo, descripcion }: CamaraEscanerProps) {
  const [estado, setEstado] = useState<Estado>("iniciando");
  const [error, setError] = useState<string | null>(null);
  const [leidos, setLeidos] = useState(0);
  const [ultimo, setUltimo] = useState<string | null>(null);
  const [torchDisponible, setTorchDisponible] = useState(false);
  const [torchEncendido, setTorchEncendido] = useState(false);

  /** Instancia viva de la librería. `unknown` porque el tipo llega con el import dinámico. */
  const lectorRef = useRef<{
    start: (c: unknown, cfg: unknown, ok: (t: string) => void, err: (m: string) => void) => Promise<null>;
    stop: () => Promise<void>;
    clear: () => void;
    isScanning: boolean;
    getRunningTrackCameraCapabilities: () => { torchFeature: () => { isSupported: () => boolean; apply: (v: boolean) => Promise<void> } };
  } | null>(null);

  /** Antirrebote: la librería avisa en CADA fotograma que decodifica, unas 10 veces por segundo. */
  const ultimaLecturaRef = useRef<{ codigo: string; cuando: number }>({ codigo: "", cuando: 0 });
  /** Lo ya leído en esta sesión de cámara. Sin esto, dejar el equipo quieto frente al lente
   *  dispara el mismo código otra vez y el lote responde «ya fue escaneado» — un regaño por algo
   *  que la persona no hizo. Se avisa en el panel, sin sonido de error y sin volver a entregarlo. */
  const yaLeidosRef = useRef<Set<string>>(new Set());
  const [repetido, setRepetido] = useState<string | null>(null);
  /** Evita que el modo estricto de React arranque la cámara dos veces. */
  const arrancandoRef = useRef(false);

  // El callback vive en un ref para que cambiarlo no reinicie la cámara. Se actualiza en un
  // efecto y no durante el render, que es lo que pide la regla `react(refs)`.
  const onLeerRef = useRef(onLeer);
  useEffect(() => {
    onLeerRef.current = onLeer;
  }, [onLeer]);

  /** Cuánto hay que encoger el visor lógico para que quepa en el diálogo. */
  const cajaRef = useRef<HTMLDivElement>(null);
  const [escala, setEscala] = useState(0.3);
  useEffect(() => {
    if (!abierto) return;
    const caja = cajaRef.current;
    if (!caja) return;
    const medir = () => setEscala(Math.max(0.1, caja.clientWidth / ANCHO_LOGICO));
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(caja);
    return () => observador.disconnect();
  }, [abierto]);

  const detener = useCallback(async () => {
    const lector = lectorRef.current;
    lectorRef.current = null;
    if (!lector) return;
    try {
      if (lector.isScanning) await lector.stop();
      lector.clear();
    } catch (e) {
      // Si ya estaba detenido, no hay nada que hacer: lo importante es soltar la cámara.
      console.error(e);
    }
  }, []);

  useEffect(() => {
    if (!abierto) {
      void detener();
      return;
    }

    let cancelado = false;
    setEstado("iniciando");
    setError(null);
    setLeidos(0);
    setUltimo(null);
    setTorchDisponible(false);
    setTorchEncendido(false);
    ultimaLecturaRef.current = { codigo: "", cuando: 0 };
    yaLeidosRef.current = new Set();
    setRepetido(null);

    async function arrancar() {
      if (arrancandoRef.current) return;
      arrancandoRef.current = true;
      try {
        // El navegador solo entrega la cámara en un origen seguro. Es LA causa número uno de que
        // "no funcione" cuando se prueba desde el celular contra la IP de la computadora.
        if (!window.isSecureContext) {
          throw new Error(
            "El navegador solo permite usar la cámara en sitios seguros (https:// o localhost). " +
              "Si estás entrando por la dirección IP de la computadora, abre la app por su dirección https.",
          );
        }
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("Este navegador no puede abrir la cámara.");
        }

        const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import("html5-qrcode");
        if (cancelado) return;

        const lector = new Html5Qrcode(ID_VISOR, {
          verbose: false,
          formatsToSupport: FORMATOS.map((f) => Html5QrcodeSupportedFormats[f]),
          // Usa el decodificador nativo del navegador cuando existe: mucho más rápido en Android.
          useBarCodeDetectorIfSupported: true,
        });
        lectorRef.current = lector as unknown as typeof lectorRef.current;

        await lector.start(
          { facingMode: "environment" },
          {
            fps: 10,
            // A propósito SIN `qrbox` ni `aspectRatio`: se decodifica el fotograma completo.
            // Un recuadro de guía se ve bonito pero recorta —el código de barras de un IMEI es
            // largo y bajo, y un QR es cuadrado, así que ninguna caja fija sirve para los dos— y
            // el resultado es el peor posible: la cámara se ve encendida y no lee nunca.
          },
          (texto: string) => {
            const codigo = texto.trim();
            if (!codigo) return;
            const ahora = Date.now();
            const { codigo: previo, cuando } = ultimaLecturaRef.current;
            // Mismo código: hay que esperar más, porque el equipo sigue frente al lente.
            if (codigo === previo && ahora - cuando < 2500) return;
            // Cualquier código: nadie cambia de equipo en menos de 800 ms.
            if (ahora - cuando < 800) return;
            ultimaLecturaRef.current = { codigo, cuando: ahora };
            if (yaLeidosRef.current.has(codigo)) {
              setRepetido(codigo);
              return;
            }
            yaLeidosRef.current.add(codigo);
            setRepetido(null);
            setUltimo(codigo);
            setLeidos((n) => n + 1);
            void onLeerRef.current(codigo);
          },
          () => {
            // Se llama en cada fotograma sin código. No es un error: se ignora a propósito.
          },
        );
        if (cancelado) {
          await detener();
          return;
        }
        setEstado("leyendo");

        // Linterna: en un estacionamiento de noche o bajo el tablero es la diferencia entre leer
        // la etiqueta o no. No todos los equipos la exponen.
        try {
          const linterna = lectorRef.current?.getRunningTrackCameraCapabilities().torchFeature();
          setTorchDisponible(!!linterna?.isSupported());
        } catch {
          setTorchDisponible(false);
        }
      } catch (e) {
        if (cancelado) return;
        console.error(e);
        const mensaje = e instanceof Error ? e.message : String(e);
        setError(
          /NotAllowedError|Permission/i.test(mensaje)
            ? "No diste permiso para usar la cámara. Habilítalo en los ajustes del navegador para este sitio y vuelve a intentar."
            : /NotFoundError|OverconstrainedError|no camera/i.test(mensaje)
              ? "No se encontró ninguna cámara en este dispositivo."
              : mensaje,
        );
        setEstado("error");
      } finally {
        arrancandoRef.current = false;
      }
    }

    void arrancar();
    return () => {
      cancelado = true;
      void detener();
    };
  }, [abierto, detener]);

  // Red de seguridad: si el componente se desmonta con la cámara encendida, se suelta igual.
  useEffect(() => () => void detener(), [detener]);

  async function alternarLinterna() {
    try {
      const linterna = lectorRef.current?.getRunningTrackCameraCapabilities().torchFeature();
      if (!linterna?.isSupported()) return;
      await linterna.apply(!torchEncendido);
      setTorchEncendido((v) => !v);
    } catch (e) {
      console.error(e);
      setTorchDisponible(false);
    }
  }

  return (
    <Dialog open={abierto} onOpenChange={onOpenChange}>
      {/* z-toast: este diálogo puede abrirse DENTRO del alta de un GPS, así que va por encima
          de cualquier otro modal, con su fondo oscuro. */}
      <DialogContent className="sm:max-w-md z-toast" classNameFondo="z-modal">
        <DialogHeader>
          <DialogTitle>{titulo ?? "Escanear con la cámara"}</DialogTitle>
          <DialogDescription>
            {descripcion ?? "Apunta al código de barras del equipo. Puedes escanear varios seguidos sin cerrar."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div
            ref={cajaRef}
            className="relative overflow-hidden rounded-lg border bg-black"
            style={{ height: estado === "leyendo" ? Math.round(ANCHO_LOGICO * escala * 0.75) : undefined }}
          >
            {/* La librería inyecta el <video> aquí dentro. El div existe siempre: si se montara
                solo al estar "leyendo", la librería no encontraría dónde dibujar.
                Ancho lógico grande + `scale` para encogerlo: ver la nota de ANCHO_LOGICO. */}
            {/* La envoltura lleva el `absolute` y la escala: la librería le pone
                `position: relative` a SU elemento (línea 142 de html5-qrcode), así que si el
                `absolute` viviera ahí lo perdería y el visor de 1280 px estiraría el diálogo. */}
            <div
              className="absolute left-0 top-0 origin-top-left"
              style={{ width: ANCHO_LOGICO, transform: `scale(${escala})` }}
            >
              <div id={ID_VISOR} className="[&_canvas]:hidden [&_video]:w-full" style={{ width: ANCHO_LOGICO }} />
            </div>

            {estado === "iniciando" && (
              <div className="flex h-56 items-center justify-center gap-2 text-sm text-white/80">
                <Loader2 className="h-4 w-4 animate-spin" />
                Encendiendo la cámara…
              </div>
            )}

            {estado === "error" && (
              <div className="flex h-56 flex-col items-center justify-center gap-2 p-6 text-center">
                <CameraOff className="h-6 w-6 text-white/70" />
                <p className="text-sm text-white/90">{error}</p>
              </div>
            )}
          </div>

          {estado === "leyendo" && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-muted-foreground" aria-live="polite">
                {leidos === 0 ? (
                  "Buscando un código…"
                ) : (
                  <>
                    <span className="font-semibold text-foreground">{leidos}</span> leído{leidos === 1 ? "" : "s"}
                    {ultimo && <span className="ml-1 font-mono">· {ultimo}</span>}
                  </>
                )}
                {/* El aviso acompaña a la cuenta en vez de reemplazarla: la persona necesita ver
                    las dos cosas a la vez. */}
                {repetido && <span className="ml-2 font-medium text-warning">· ese equipo ya se leyó</span>}
              </span>
              {torchDisponible && (
                <Button type="button" variant="outline" size="sm" onClick={() => void alternarLinterna()}>
                  <Flashlight className="h-3.5 w-3.5" />
                  {torchEncendido ? "Apagar luz" : "Encender luz"}
                </Button>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            <Camera className="h-4 w-4" />
            Terminar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
