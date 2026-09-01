import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Loader2, MapPin, RefreshCw, Satellite } from "lucide-react";
import { toast } from "sonner";

import { CargandoKotan } from "@/components/common/CargandoKotan";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CENTRO_COMITAN, loadGoogleMaps } from "@/lib/googleMaps";
import { reintentarGeocodificacion, subscribeClientes } from "@/services/clienteService";
import { subscribeVehiculos } from "@/services/vehiculoService";
import type { Cliente, Vehiculo } from "@/types";

interface GrupoUbicacion {
  cliente: Cliente;
  vehiculos: Vehiculo[];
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
    .map(
      (v) =>
        `<div style="font-size:12px;padding:3px 0;border-top:1px solid #eee">${escapeHtml(v.placas)} — ${escapeHtml(v.marca)} ${escapeHtml(v.modelo)}${v.gpsId ? " · GPS instalado" : " · sin GPS"}</div>`,
    )
    .join("");
  const html = `<div style="font-family:system-ui,sans-serif;min-width:190px"><p style="font-weight:600;margin:0 0 4px">${escapeHtml(cliente.nombreCompleto)}</p><p style="margin:0 0 6px;color:#666;font-size:12px">${escapeHtml(cliente.direccion ?? "")}</p>${filas}</div>`;
  infoWindow.setContent(html);
  infoWindow.open({ map: mapa, anchor: marcador });
}

/** Lo que hay que comparar para saber si un pin cambió de verdad. Si la firma es la misma, el
 *  marcador se deja tal cual: no se destruye ni se vuelve a crear. */
function firmaDe(g: GrupoUbicacion): string {
  return `${g.cliente.lat}|${g.cliente.lng}|${g.cliente.nombreCompleto}|${g.vehiculos.length}`;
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
    return () => {
      unsubClientes();
      unsubVehiculos();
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

  const grupos = useMemo<GrupoUbicacion[]>(() => {
    const porCliente = new Map<string, Vehiculo[]>();
    vehiculos.forEach((v) => {
      const lista = porCliente.get(v.clienteId) ?? [];
      lista.push(v);
      porCliente.set(v.clienteId, lista);
    });
    return clientes
      .filter((c) => c.lat != null && c.lng != null && porCliente.has(c.id))
      .map((c) => ({ cliente: c, vehiculos: porCliente.get(c.id) ?? [] }));
  }, [clientes, vehiculos]);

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
          ? { text: String(grupo.vehiculos.length), color: "#fff", fontSize: "11px", fontWeight: "600" }
          : undefined;

      const existente = vivos.get(id);
      if (existente) {
        existente.datos = grupo;
        if (existente.firma !== firma) {
          existente.firma = firma;
          existente.marcador.setPosition(posicion);
          existente.marcador.setTitle(grupo.cliente.nombreCompleto);
          existente.marcador.setLabel(etiqueta ?? null);
        }
        return;
      }

      const marcador = new google.maps.Marker({
        position: posicion,
        map: mapa,
        title: grupo.cliente.nombreCompleto,
        label: etiqueta,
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
    <PageContainer title="Mapa de flota" description="Ubicación aproximada de clientes con vehículos, a partir de su dirección registrada.">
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
