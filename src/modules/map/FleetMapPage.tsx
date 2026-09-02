import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Loader2, MapPin, RefreshCw, Satellite } from "lucide-react";
import { toast } from "sonner";

import { CargandoKotan } from "@/components/common/CargandoKotan";
import { PageContainer } from "@/components/layout/PageContainer";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CENTRO_COMITAN, loadGoogleMaps } from "@/lib/googleMaps";
import { reintentarGeocodificacion, subscribeClientes } from "@/services/clienteService";
import { subscribeVehiculos } from "@/services/vehiculoService";
import { subscribeDispositivosGps } from "@/services/gpsService";
import type { Cliente, DispositivoGps, Vehiculo } from "@/types";

/** Qué se pinta en el mapa. */
type Capa = "todos" | "sin-gps" | "taller";

/** El estado operativo de un punto, que es lo que decide el COLOR del pin. Con prioridad: si una
 *  unidad está en taller eso manda sobre «le falta GPS», porque es lo que hay que atender hoy. */
type EstadoPunto = "ok" | "sin-gps" | "taller";

function estadoDe(sinGps: number, enTaller: number): EstadoPunto {
  if (enTaller > 0) return "taller";
  if (sinGps > 0) return "sin-gps";
  return "ok";
}

/** Los pines se dibujan con SVG en línea y no con imágenes: cero peticiones extra y el color sale
 *  del estado. Google Maps acepta una data-URL como icono. */
const COLOR_PUNTO: Record<EstadoPunto, string> = {
  ok: "#00A040",
  "sin-gps": "#64748B",
  taller: "#B45309",
};

function iconoPin(estado: EstadoPunto): google.maps.Icon {
  const color = COLOR_PUNTO[estado];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="40" viewBox="0 0 30 40"><path d="M15 0C6.7 0 0 6.7 0 15c0 10.5 15 25 15 25s15-14.5 15-25C30 6.7 23.3 0 15 0z" fill="${color}"/><circle cx="15" cy="15" r="6" fill="#fff"/></svg>`;
  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    scaledSize: new google.maps.Size(30, 40),
    labelOrigin: new google.maps.Point(15, 14),
  };
}

interface GrupoUbicacion {
  cliente: Cliente;
  vehiculos: Vehiculo[];
  sinGps: number;
  enTaller: number;
  estado: EstadoPunto;
}

function escapeHtml(value: string): string {
  const map: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return value.replace(/[&<>"']/g, (ch) => map[ch] ?? ch);
}

/** El globo de un pin. Vive fuera del componente para que el listener de cada marcador se pueda
 *  crear UNA sola vez y no haya que recrearlo en cada snapshot. */
function abrirGlobo(
  infoWindow: google.maps.InfoWindow,
  mapa: google.maps.Map,
  cliente: Cliente,
  vs: Vehiculo[],
  marcador: google.maps.Marker,
) {
  const filas = vs
    .map((v) => {
      const conGps = !!v.gpsId;
      const enTaller = v.estatus === "En Taller";
      const etiqueta = enTaller
        ? '<span style="color:#B45309;font-weight:600">en taller</span>'
        : conGps
          ? '<span style="color:#00A040">GPS instalado</span>'
          : '<span style="color:#64748B;font-weight:600">sin GPS</span>';
      return `<div style="font-size:12px;padding:3px 0;border-top:1px solid #eee;display:flex;justify-content:space-between;gap:10px"><span><b>${escapeHtml(v.placas)}</b> ${escapeHtml(v.marca)} ${escapeHtml(v.modelo)}</span>${etiqueta}</div>`;
    })
    .join("");
  const conGps = vs.filter((v) => v.gpsId).length;
  const resumen = `<p style="margin:0 0 6px;font-size:11px;color:#444"><b>${vs.length}</b> unidad(es) · <b>${conGps}</b> con GPS · <b>${vs.length - conGps}</b> sin GPS</p>`;
  const html = `<div style="font-family:system-ui,sans-serif;min-width:220px"><p style="font-weight:600;margin:0 0 2px">${escapeHtml(cliente.nombreCompleto)}</p><p style="margin:0 0 6px;color:#666;font-size:12px">${escapeHtml(cliente.direccion ?? "")}</p>${resumen}${filas}</div>`;
  infoWindow.setContent(html);
  infoWindow.open({ map: mapa, anchor: marcador });
}

/** Lo que hay que comparar para saber si un pin cambió de verdad. Si la firma es la misma, el
 *  marcador se deja tal cual: no se destruye ni se vuelve a crear. */
function firmaDe(g: GrupoUbicacion): string {
  return `${g.cliente.lat}|${g.cliente.lng}|${g.cliente.nombreCompleto}|${g.vehiculos.length}|${g.estado}`;
}

interface EntradaMarcador {
  marcador: google.maps.Marker;
  datos: GrupoUbicacion;
  firma: string;
}

/**
 * Mapa de flota: ubica a cada cliente (con vehículos) en el mapa usando la dirección
 * registrada, geocodificada con la Google Geocoding API. NO es rastreo GPS en tiempo real —
 * ver PROJECT_SPEC.md sección 9.1. Cuando KOTAN tenga una fuente de posición real de los
 * dispositivos, esos datos pueden alimentar este mismo mapa en vez de (o junto a) los
 * marcadores por dirección.
 */
export default function FleetMapPage() {
  const mapDivRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  /** id de cliente -> marcador vivo. Antes era un arreglo que se vaciaba entero en cada snapshot
   *  de Firestore: 500 destrucciones y 500 creaciones por cada escritura de cualquier cliente. */
  const markersRef = useRef<Map<string, EntradaMarcador>>(new Map());
  /** El encuadre automático se hace UNA vez. Repetirlo devolvía el mapa a su posición original
   *  mientras la persona lo estaba navegando. */
  const yaEncuadroRef = useRef(false);
  /** Qué `?cliente=` ya se atendió, para no volver a centrar el mapa en cada snapshot. */
  const enfocadoAtendidoRef = useRef<string | null>(null);
  const infoWindowRef = useRef<google.maps.InfoWindow | null>(null);

  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);
  const [dispositivos, setDispositivos] = useState<DispositivoGps[]>([]);
  /** Qué se pinta. Es el filtro que convierte el mapa en una herramienta y no en un adorno. */
  const [capa, setCapa] = useState<Capa>("todos");
  const [mapaListo, setMapaListo] = useState(false);
  /** `?cliente=<id>`: a quién hay que enfocar al llegar. Antes «Ver en mapa» navegaba a /mapa a
   *  secas y el mapa hacía fitBounds sobre TODOS los clientes: la persona aterrizaba en un mapa con
   *  N pines sin saber cuál era el suyo. */
  const [paramsUrl] = useSearchParams();
  const clienteEnfocado = paramsUrl.get("cliente");
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [reintentando, setReintentando] = useState(false);
  const [progreso, setProgreso] = useState<{ hechos: number; total: number } | null>(null);

  useEffect(() => {
    const unsubClientes = subscribeClientes(setClientes, (error) => console.error(error));
    const unsubVehiculos = subscribeVehiculos(setVehiculos, (error) => console.error(error));
    // La capa de equipos: es lo que convierte el mapa de un directorio de direcciones en un mapa
    // de operación («¿dónde tengo unidades sin GPS?»). Se comparte con el listener que ya usan
    // Inventario y el Dashboard, así que no cuesta lecturas nuevas — ver la nota de Spark en
    // useEstadoConexion sobre por qué la consulta tiene que ser idéntica.
    const unsubGps = subscribeDispositivosGps(setDispositivos, (error) => console.error(error));
    return () => {
      unsubClientes();
      unsubVehiculos();
      unsubGps();
    };
  }, []);

  useEffect(() => {
    let cancelado = false;
    loadGoogleMaps()
      .then(() => {
        if (cancelado || !mapDivRef.current) return;
        mapRef.current = new google.maps.Map(mapDivRef.current, {
          center: CENTRO_COMITAN,
          zoom: 13,
          streetViewControl: false,
          mapTypeControl: false,
        });
        infoWindowRef.current = new google.maps.InfoWindow();
        setMapaListo(true);
      })
      .catch((error: unknown) => {
        console.error(error);
        if (!cancelado) setErrorCarga(error instanceof Error ? error.message : "No se pudo cargar el mapa.");
      });
    return () => {
      cancelado = true;
    };
  }, []);

  const gpsInstaladosPorVehiculo = useMemo(() => {
    const mapa = new Map<string, DispositivoGps>();
    dispositivos.forEach((d) => {
      if (d.vehiculoId) mapa.set(d.vehiculoId, d);
    });
    return mapa;
  }, [dispositivos]);

  const grupos = useMemo<GrupoUbicacion[]>(() => {
    const porCliente = new Map<string, Vehiculo[]>();
    vehiculos.forEach((v) => {
      const lista = porCliente.get(v.clienteId) ?? [];
      lista.push(v);
      porCliente.set(v.clienteId, lista);
    });
    return clientes
      .filter((c) => c.lat != null && c.lng != null && porCliente.has(c.id))
      .map((c) => {
        const suyos = porCliente.get(c.id) ?? [];
        const sinGps = suyos.filter((v) => !gpsInstaladosPorVehiculo.has(v.id)).length;
        const enTaller = suyos.filter((v) => v.estatus === "En Taller").length;
        return { cliente: c, vehiculos: suyos, sinGps, enTaller, estado: estadoDe(sinGps, enTaller) };
      })
      // El filtro de capa: se aplica ANTES de crear los pines, así que el mapa se limpia de
      // verdad en vez de pintar cien alfileres y esconder noventa.
      .filter((g) => (capa === "todos" ? true : capa === "sin-gps" ? g.sinGps > 0 : g.enTaller > 0));
  }, [clientes, vehiculos, gpsInstaladosPorVehiculo, capa]);

  /** Los conteos de cada capa. Se calculan sobre TODOS los puntos ubicables, no sobre los ya
   *  filtrados: si no, elegir «Sin GPS» dejaría el resto de los botones en cero. */
  const conteos = useMemo(() => {
    const porCliente = new Map<string, Vehiculo[]>();
    vehiculos.forEach((v) => {
      const lista = porCliente.get(v.clienteId) ?? [];
      lista.push(v);
      porCliente.set(v.clienteId, lista);
    });
    const ubicables = clientes.filter((c) => c.lat != null && c.lng != null && porCliente.has(c.id));
    let sinGps = 0;
    let taller = 0;
    ubicables.forEach((c) => {
      const suyos = porCliente.get(c.id) ?? [];
      if (suyos.some((v) => !gpsInstaladosPorVehiculo.has(v.id))) sinGps++;
      if (suyos.some((v) => v.estatus === "En Taller")) taller++;
    });
    return { todos: ubicables.length, sinGps, taller };
  }, [clientes, vehiculos, gpsInstaladosPorVehiculo]);

  const clientesSinUbicar = useMemo(() => clientes.filter((c) => c.direccion?.trim() && (c.lat == null || c.lng == null)), [clientes]);
  /** Los que nunca se han intentado. Los que ya fallaron por dirección irresoluble se separan:
   *  reintentarlos en cada clic era pagarle a Google por el mismo «no existe» una y otra vez. */
  const nuncaIntentados = useMemo(() => clientesSinUbicar.filter((c) => !c.geocodeFallido), [clientesSinUbicar]);
  const yaFallaron = useMemo(() => clientesSinUbicar.filter((c) => c.geocodeFallido), [clientesSinUbicar]);
  const porUbicar = nuncaIntentados.length > 0 ? nuncaIntentados : yaFallaron;

  useEffect(() => {
    const mapa = mapRef.current;
    const globo = infoWindowRef.current;
    if (!mapaListo || !mapa || !globo) return;

    const vivos = markersRef.current;
    const idsAhora = new Set(grupos.map((g) => g.cliente.id));

    // 1) Quitar solo los que ya no están.
    vivos.forEach((entrada, id) => {
      if (idsAhora.has(id)) return;
      google.maps.event.clearInstanceListeners(entrada.marcador);
      entrada.marcador.setMap(null);
      vivos.delete(id);
    });

    // 2) Crear los nuevos y actualizar EN SITIO los que cambiaron. Un pin que no cambió no se
    //    toca: el mapa deja de parpadear con cada escritura ajena.
    grupos.forEach((grupo) => {
      const id = grupo.cliente.id;
      const firma = firmaDe(grupo);
      const posicion = { lat: grupo.cliente.lat as number, lng: grupo.cliente.lng as number };
      const etiqueta =
        grupo.vehiculos.length > 1
          ? { text: String(grupo.vehiculos.length), color: COLOR_PUNTO[grupo.estado], fontSize: "11px", fontWeight: "700" }
          : undefined;

      const existente = vivos.get(id);
      if (existente) {
        existente.datos = grupo;
        if (existente.firma !== firma) {
          existente.firma = firma;
          existente.marcador.setPosition(posicion);
          existente.marcador.setTitle(grupo.cliente.nombreCompleto);
          existente.marcador.setLabel(etiqueta ?? null);
          existente.marcador.setIcon(iconoPin(grupo.estado));
        }
        return;
      }

      const marcador = new google.maps.Marker({
        position: posicion,
        map: mapa,
        title: grupo.cliente.nombreCompleto,
        label: etiqueta,
        icon: iconoPin(grupo.estado),
      });
      // El listener se crea una sola vez y lee los datos frescos del Map, no de un closure viejo.
      marcador.addListener("click", () => {
        const entrada = markersRef.current.get(id);
        if (entrada) abrirGlobo(globo, mapa, entrada.datos.cliente, entrada.datos.vehiculos, entrada.marcador);
      });
      vivos.set(id, { marcador, datos: grupo, firma });
    });

    if (vivos.size === 0) return;

    // 3) Encuadre. Con ?cliente=<id> se centra en ESE cliente; si no, se encuadra la flota una
    //    sola vez. Antes el fitBounds corría en cada snapshot y devolvía el mapa a su encuadre
    //    original mientras la persona lo estaba navegando.
    const enfocada = clienteEnfocado ? vivos.get(clienteEnfocado) : undefined;
    if (enfocada) {
      if (enfocadoAtendidoRef.current !== clienteEnfocado) {
        enfocadoAtendidoRef.current = clienteEnfocado;
        yaEncuadroRef.current = true;
        mapa.setCenter({ lat: enfocada.datos.cliente.lat as number, lng: enfocada.datos.cliente.lng as number });
        mapa.setZoom(16);
        abrirGlobo(globo, mapa, enfocada.datos.cliente, enfocada.datos.vehiculos, enfocada.marcador);
      }
      return;
    }

    if (!yaEncuadroRef.current) {
      yaEncuadroRef.current = true;
      const limites = new google.maps.LatLngBounds();
      vivos.forEach((e) => limites.extend({ lat: e.datos.cliente.lat as number, lng: e.datos.cliente.lng as number }));
      if (!limites.isEmpty()) mapa.fitBounds(limites, 60);
    }
  }, [grupos, mapaListo, clienteEnfocado]);

  // Al salir de la página se sueltan todos los pines.
  useEffect(() => {
    const vivos = markersRef.current;
    return () => {
      vivos.forEach((entrada) => {
        google.maps.event.clearInstanceListeners(entrada.marcador);
        entrada.marcador.setMap(null);
      });
      vivos.clear();
    };
  }, []);

  /** Cuántas direcciones se resuelven a la vez. Uno por uno eran 100-200 s con el botón muerto;
   *  las 500 de golpe se comen la cuota por segundo de Google y devuelven OVER_QUERY_LIMIT. */
  const EN_PARALELO = 4;

  async function handleReintentarTodos() {
    if (porUbicar.length === 0) return;
    setReintentando(true);
    setProgreso({ hechos: 0, total: porUbicar.length });

    let exitos = 0;
    let hechos = 0;
    let cortado: string | null = null;
    const pendientes = [...porUbicar];

    async function trabajador() {
      for (;;) {
        if (cortado) return;
        const cliente = pendientes.shift();
        if (!cliente) return;
        try {
          if (await reintentarGeocodificacion(cliente)) exitos++;
        } catch (error) {
          console.error(error);
          const mensaje = error instanceof Error ? error.message : String(error);
          // Cuota agotada o clave sin permisos: seguir es tirar dinero y llamadas a la basura.
          if (/OVER_QUERY_LIMIT|REQUEST_DENIED|OVER_DAILY_LIMIT/.test(mensaje)) {
            cortado = mensaje;
            return;
          }
        } finally {
          hechos++;
          setProgreso({ hechos, total: porUbicar.length });
        }
      }
    }

    try {
      await Promise.all(Array.from({ length: Math.min(EN_PARALELO, pendientes.length) }, trabajador));
      if (cortado) {
        toast.error(`Se detuvo el reintento: Google respondió ${cortado}. Se ubicaron ${exitos} antes de parar.`);
      } else if (exitos === 0) {
        toast.warning(`Ninguna de las ${porUbicar.length} direcciones se pudo ubicar. Revisa que estén completas.`);
      } else {
        toast.success(`${exitos} de ${porUbicar.length} dirección(es) ubicadas.`);
      }
    } finally {
      setReintentando(false);
      setProgreso(null);
    }
  }

  return (
    <PageContainer
      title="Mapa de flota"
      description="Dónde están tus unidades y cuáles necesitan atención, a partir de la dirección registrada de cada cliente."
    >
      {/* LAS CAPAS (paso 51): antes el mapa solo respondía «¿dónde vive este cliente?». Con esto
          responde las preguntas que de verdad se hacen en la oficina: ¿a quién le falta equipo?
          ¿quién tiene una unidad parada? Filtrar ANTES de crear los pines (ver `grupos`) hace que
          el mapa se limpie de verdad, en vez de pintar cien alfileres y esconder noventa. */}
      <div className="mb-4 flex flex-wrap items-center gap-2" data-capas="">
        {([
          ["todos", "Todos", conteos.todos],
          ["sin-gps", "Sin GPS", conteos.sinGps],
          ["taller", "En taller", conteos.taller],
        ] as const).map(([valor, etiqueta, cuantos]) => (
          <button
            key={valor}
            type="button"
            data-capa={valor}
            aria-pressed={capa === valor}
            onClick={() => setCapa(valor)}
            className={cn(
              "flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors duration-rapida",
              capa === valor
                ? "border-primary/40 bg-primary/10 text-primary"
                : "border-slate-200 text-muted-foreground hover:bg-accent dark:border-slate-800",
            )}
          >
            {valor !== "todos" && (
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: COLOR_PUNTO[valor] }} aria-hidden="true" />
            )}
            {etiqueta}
            <span className="font-mono opacity-70">{cuantos}</span>
          </button>
        ))}
      </div>
      <Card className="mb-4 border-dashed">
        <CardContent className="flex items-start gap-3 pt-4 text-sm text-muted-foreground">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Este mapa ubica a los clientes por su <strong>dirección registrada</strong>, no es rastreo GPS en tiempo real. Cuando definan una
            fuente de posición en vivo de los dispositivos, se puede conectar aquí.
          </p>
        </CardContent>
      </Card>

      {clientesSinUbicar.length > 0 && (
        <Card className="mb-4">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-4">
            <div className="space-y-0.5">
              <p className="text-sm text-muted-foreground">
                {clientesSinUbicar.length} cliente(s) con dirección pendiente de ubicar en el mapa.
              </p>
              {nuncaIntentados.length > 0 && yaFallaron.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  {yaFallaron.length} de ellas ya se intentaron y no se pudieron resolver; esta vez solo se reintentan las{" "}
                  {nuncaIntentados.length} nuevas.
                </p>
              )}
              {nuncaIntentados.length === 0 && yaFallaron.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  Todas se intentaron ya sin éxito. Reintentar solo sirve si se corrigió la dirección.
                </p>
              )}
              {progreso && (
                <p className="text-xs font-medium text-foreground">
                  Ubicando… {progreso.hechos} de {progreso.total}
                </p>
              )}
            </div>
            <Button variant="outline" size="sm" onClick={() => void handleReintentarTodos()} disabled={reintentando}>
              {reintentando ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Reintentar {porUbicar.length === clientesSinUbicar.length ? "ubicación" : `las ${porUbicar.length} nuevas`}
            </Button>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="p-0">
          {errorCarga ? (
            <div className="flex h-[520px] flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground">
              <Satellite className="h-6 w-6" />
              <p>{errorCarga}</p>
              <p className="text-xs">Revisa que VITE_GOOGLE_MAPS_API_KEY esté configurada y que la Maps JavaScript API esté habilitada.</p>
            </div>
          ) : (
            <div className="relative h-[520px] w-full overflow-hidden rounded-lg">
              {!mapaListo && (
                <div className="absolute inset-0 flex items-center justify-center bg-muted/30">
                  <CargandoKotan />
                </div>
              )}
              <div ref={mapDivRef} className="h-full w-full" />
            </div>
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
