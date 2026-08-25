import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, MapPin, RefreshCw, Satellite } from "lucide-react";
import { toast } from "sonner";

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
  const markersRef = useRef<google.maps.Marker[]>([]);
  const infoWindowRef = useRef<google.maps.InfoWindow | null>(null);

  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);
  const [mapaListo, setMapaListo] = useState(false);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [reintentando, setReintentando] = useState(false);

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

  useEffect(() => {
    if (!mapaListo || !mapRef.current) return;

    markersRef.current.forEach((m) => m.setMap(null));
    markersRef.current = [];

    if (grupos.length === 0) return;

    const bounds = new google.maps.LatLngBounds();

    grupos.forEach(({ cliente, vehiculos: vs }) => {
      const position = { lat: cliente.lat as number, lng: cliente.lng as number };
      const marker = new google.maps.Marker({
        position,
        map: mapRef.current ?? undefined,
        title: cliente.nombreCompleto,
        label: vs.length > 1 ? { text: String(vs.length), color: "#fff", fontSize: "11px", fontWeight: "600" } : undefined,
      });

      marker.addListener("click", () => {
        if (!infoWindowRef.current || !mapRef.current) return;
        const filas = vs
          .map(
            (v) =>
              `<div style="font-size:12px;padding:3px 0;border-top:1px solid #eee">${escapeHtml(v.placas)} — ${escapeHtml(v.marca)} ${escapeHtml(v.modelo)}${v.gpsId ? " · GPS instalado" : " · sin GPS"}</div>`,
          )
          .join("");
        const html = `<div style="font-family:system-ui,sans-serif;min-width:190px"><p style="font-weight:600;margin:0 0 4px">${escapeHtml(cliente.nombreCompleto)}</p><p style="margin:0 0 6px;color:#666;font-size:12px">${escapeHtml(cliente.direccion ?? "")}</p>${filas}</div>`;
        infoWindowRef.current.setContent(html);
        infoWindowRef.current.open({ map: mapRef.current, anchor: marker });
      });

      markersRef.current.push(marker);
      bounds.extend(position);
    });

    if (!bounds.isEmpty()) {
      mapRef.current.fitBounds(bounds, 60);
    }
  }, [grupos, mapaListo]);

  async function handleReintentarTodos() {
    setReintentando(true);
    let exitos = 0;
    try {
      for (const cliente of clientesSinUbicar) {
        try {
          const ok = await reintentarGeocodificacion(cliente);
          if (ok) exitos++;
        } catch (error) {
          console.error(error);
        }
      }
      toast.success(`${exitos} de ${clientesSinUbicar.length} dirección(es) ubicadas.`);
    } finally {
      setReintentando(false);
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
            <p className="text-sm text-muted-foreground">{clientesSinUbicar.length} cliente(s) con dirección pendiente de ubicar en el mapa.</p>
            <Button variant="outline" size="sm" onClick={handleReintentarTodos} disabled={reintentando}>
              {reintentando ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Reintentar ubicación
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
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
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
