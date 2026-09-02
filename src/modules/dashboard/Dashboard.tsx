import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  CalendarClock,
  Car,
  Link2,
  Loader2,
  PackagePlus,
  PackageX,
  Radio,
  Satellite,
  Unlink,
  Users,
  Wallet,
  Wrench,
  XCircle,
  type LucideIcon,
} from "lucide-react";

import { PageContainer } from "@/components/layout/PageContainer";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/context/AuthContext";
import { cn } from "@/lib/utils";
import { subscribeClientes } from "@/services/clienteService";
import { subscribeDispositivosGps } from "@/services/gpsService";
import { subscribeHistorialTraspasos } from "@/services/historialGpsService";
import { subscribeMantenimientosOperativos } from "@/services/mantenimientoService";
import { listarStaffActivo } from "@/services/usuarioService";
import { subscribeVehiculos } from "@/services/vehiculoService";
import {
  ESTATUS_GPS_LABELS,
  TIPO_EVENTO_GPS_LABELS,
  TIPO_SERVICIO_MANTENIMIENTO_LABELS,
  type Cliente,
  type DispositivoGps,
  type EstatusGPS,
  type HistorialGpsTraspaso,
  type Mantenimiento,
  type TipoEventoGPS,
  type Usuario,
  type Vehiculo,
} from "@/types";
import { calcularResumenFinanzas, periodoDeFecha } from "@/utils/facturacion";
import { formatFecha, formatFechaHora, formatMoneda } from "@/utils/format";

const ESTATUS_GPS_ORDEN: EstatusGPS[] = ["EN_STOCK", "INSTALADO", "EN_REPARACION", "BAJA_DEFECTUOSO", "EXTRAVIADO"];

/** Ícono por tipo de evento en la bitácora de GPS (ver historial_gps_traspasos). */
/**
 * Icono por tipo de evento. `ICONO_EVENTO[x] ?? Radio` — el respaldo NO es cosmético (paso 54):
 * las reglas de Firestore solo exigen que `tipoEvento` sea un string, así que un valor que no
 * esté en este mapa (dato viejo, edición manual en la consola, un tipo nuevo que se agregue
 * primero al servicio y luego aquí) devolvía `undefined`, y renderizar `<undefined />` **tumbaba
 * el Dashboard entero a pantalla blanca**. Encontrado simulando la app con datos sembrados.
 */
const ICONO_EVENTO: Record<TipoEventoGPS, LucideIcon> = {
  ALTA_INVENTARIO: PackagePlus,
  INSTALACION: Link2,
  CAMBIO_GPS_DESMONTE: Unlink,
  TRASPASO_VEHICULO: ArrowLeftRight,
  BAJA: XCircle,
};

interface KpiTileProps {
  label: string;
  value: number | string;
  hint: string;
  icon: LucideIcon;
  /** Resalta la tarjeta en ámbar cuando el número representa algo que requiere atención. */
  alerta?: boolean;
  /** A dónde lleva al pulsarla, ya con el filtro puesto. Sin esto la tarjeta no es pulsable. */
  a?: string;
  /** Texto del enlace que asoma al pasar el ratón. */
  verTexto?: string;
}

function KpiTile({ label, value, hint, icon: Icon, alerta, a, verTexto }: KpiTileProps) {
  const contenido = (
    <>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
        <Icon className={cn("h-4 w-4", alerta ? "text-warning" : "text-muted-foreground")} />
      </CardHeader>
      <CardContent>
        <div className={cn("text-2xl font-bold", alerta && "text-warning")}>{value}</div>
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
        {a && (
          <p className="mt-2 flex items-center gap-1 text-[11px] font-medium text-primary opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
            {verTexto ?? "Ver"}
            <ArrowRight className="h-3 w-3" />
          </p>
        )}
      </CardContent>
    </>
  );

  // Sin destino la tarjeta es solo un dato; con destino es un <Link> de verdad, no un div con
  // onClick: así funciona con teclado, se puede abrir en pestaña nueva y un lector de pantalla la
  // anuncia como enlace.
  if (!a) return <Card>{contenido}</Card>;
  return (
    <Card className="group relative transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-within:border-primary/40">
      <Link to={a} className="absolute inset-0 z-10 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`${label}: ${value}. ${verTexto ?? "Ver"}`} />
      {contenido}
    </Card>
  );
}

/**
 * Dashboard con datos reales (Paso 7): resumen operativo alimentado por las mismas suscripciones
 * en tiempo real que usan Vehículos, Clientes, Inventario, Mantenimientos y Reportes — no hay una
 * colección/servicio propio de "estadísticas", todo se deriva aquí con useMemo a partir de los
 * datos ya existentes.
 */
export default function Dashboard() {
  const { usuario } = useAuth();

  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);
  const [dispositivos, setDispositivos] = useState<DispositivoGps[]>([]);
  const [mantenimientos, setMantenimientos] = useState<Mantenimiento[]>([]);
  const [historial, setHistorial] = useState<HistorialGpsTraspaso[]>([]);
  const [tecnicos, setTecnicos] = useState<Usuario[]>([]);
  const [cargando, setCargando] = useState(true);
  // "Ahora" para calcular mantenimientos vencidos — se fija cada vez que llega una nueva
  // instantánea de mantenimientos (no en cada render): React no permite leer Date.now()
  // directamente al renderizar (rompe la pureza del render), así que se captura en el callback
  // del listener, que sí es un buen lugar para efectos secundarios.
  const [horaCorte, setHoraCorte] = useState(0);
  // "YYYY-MM" de hoy, para el KPI de cartera vencida — mismo motivo que horaCorte (ver
  // src/utils/facturacion.ts).
  const [periodoHoy, setPeriodoHoy] = useState<string | null>(null);

  useEffect(() => {
    // ANTES esto era un contador que subía en CADA instantánea. Como onSnapshot emite muchas veces
    // por fuente (caché primero, servidor después, y otra vez con cada cambio), bastaba con que
    // `pagos` emitiera seis veces antes de que llegaran clientes y vehículos para que la pantalla se
    // diera por cargada estando vacía. Con un Set se marca UNA vez por fuente, pase lo que pase.
    // Es el mismo patrón que ya usaba ReportsPage.
    const fuentesListas = new Set<string>();
    const TOTAL_FUENTES = 5;
    function marcarLista(fuente: string) {
      fuentesListas.add(fuente);
      if (fuentesListas.size >= TOTAL_FUENTES) setCargando(false);
    }
    function manejarError(error: unknown) {
      console.error(error);
    }

    const unsubClientes = subscribeClientes((data) => {
      setClientes(data);
      marcarLista("clientes");
    }, manejarError);
    const unsubVehiculos = subscribeVehiculos((data) => {
      setVehiculos(data);
      marcarLista("vehiculos");
    }, manejarError);
    const unsubDispositivos = subscribeDispositivosGps((data) => {
      setDispositivos(data);
      marcarLista("dispositivos");
    }, manejarError);
    // Vista operativa (paso 53): TODOS los abiertos + 3 meses de historia. Las alarmas de
    // vencidos son exactas porque los abiertos vienen completos, sin ventana.
    const unsubMantenimientos = subscribeMantenimientosOperativos((data) => {
      setMantenimientos(data);
      setHoraCorte(Date.now());
      // El "hoy" del KPI de cartera se fija aquí (antes lo fijaba la instantánea de pagos, que ya no existe).
      setPeriodoHoy(periodoDeFecha(new Date()));
      marcarLista("mantenimientos");
    }, manejarError);
    const unsubHistorial = subscribeHistorialTraspasos((data) => {
      setHistorial(data);
      marcarLista("historial");
    }, manejarError);
    listarStaffActivo().then(setTecnicos).catch(manejarError);

    return () => {
      unsubClientes();
      unsubVehiculos();
      unsubDispositivos();
      unsubMantenimientos();
      unsubHistorial();
    };
  }, []);

  const vehiculosPorId = useMemo(() => new Map(vehiculos.map((v) => [v.id, v])), [vehiculos]);
  const tecnicosPorId = useMemo(() => new Map(tecnicos.map((t) => [t.uid, t])), [tecnicos]);

  const kpis = useMemo(() => {
    const gpsAtencion = dispositivos.filter(
      (d) => d.estatus === "EN_REPARACION" || d.estatus === "EXTRAVIADO" || d.estatus === "BAJA_DEFECTUOSO",
    ).length;
    const mantenimientosAbiertos = mantenimientos.filter((m) => m.estatus !== "COMPLETADO");
    const mantenimientosVencidos = mantenimientosAbiertos.filter((m) => (m.fechaProgramada?.toMillis() ?? Infinity) < horaCorte).length;

    return {
      clientesActivos: clientes.filter((c) => c.estatus === "Activo").length,
      clientesTotal: clientes.length,
      vehiculosActivos: vehiculos.filter((v) => v.estatus === "Activo").length,
      vehiculosTotal: vehiculos.length,
      gpsInstalados: dispositivos.filter((d) => d.estatus === "INSTALADO").length,
      gpsEnStock: dispositivos.filter((d) => d.estatus === "EN_STOCK").length,
      gpsAtencion,
      vehiculosSinGps: vehiculos.filter((v) => v.estatus === "Activo" && !v.gpsId).length,
      mantenimientosAbiertos: mantenimientosAbiertos.length,
      mantenimientosVencidos,
    };
  }, [clientes, vehiculos, dispositivos, mantenimientos, horaCorte]);

  // Cartera vencida — mismo cálculo que usa el módulo de Finanzas (ver facturacion.ts), para que
  // el KPI de aquí y el estado de cuenta de allá nunca se desalineen. Desde el paso 53 sale del
  // estado de cuenta denormalizado de cada vehículo: el Dashboard ya NO lee la colección `pagos`.
  const resumenFinanzas = useMemo(
    () => (periodoHoy ? calcularResumenFinanzas(clientes, vehiculos, periodoHoy) : null),
    [clientes, vehiculos, periodoHoy],
  );

  const gpsPorEstatus = useMemo(() => {
    const conteo: Record<EstatusGPS, number> = {
      EN_STOCK: 0,
      INSTALADO: 0,
      EN_REPARACION: 0,
      BAJA_DEFECTUOSO: 0,
      EXTRAVIADO: 0,
    };
    dispositivos.forEach((d) => {
      conteo[d.estatus] += 1;
    });
    return conteo;
  }, [dispositivos]);

  const proximosMantenimientos = useMemo(
    () =>
      mantenimientos
        .filter((m) => m.estatus !== "COMPLETADO")
        .slice()
        .sort((a, b) => (a.fechaProgramada?.toMillis() ?? Infinity) - (b.fechaProgramada?.toMillis() ?? Infinity))
        .slice(0, 6),
    [mantenimientos],
  );

  const actividadReciente = useMemo(() => historial.slice(0, 8), [historial]);

  const nombrePila = usuario?.nombre?.split(" ")[0] ?? "";

  return (
    <PageContainer title={`Hola, ${nombrePila}`} description="Resumen operativo de la flota KOTAN.">
      {cargando ? (
        <Card>
          <CardContent className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
            Cargando resumen…
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            <KpiTile
              label="Clientes activos"
              value={kpis.clientesActivos}
              hint={`de ${kpis.clientesTotal} registrados`}
              icon={Users}
              a="/clientes?estatus=Activo"
              verTexto="Ver clientes activos"
            />
            <KpiTile
              label="Vehículos activos"
              value={kpis.vehiculosActivos}
              hint={`de ${kpis.vehiculosTotal} registrados`}
              icon={Car}
              a="/vehiculos?estatus=Activo"
              verTexto="Ver vehículos activos"
            />
            <KpiTile
              label="GPS instalados"
              value={kpis.gpsInstalados}
              hint={`${kpis.gpsEnStock} en stock`}
              icon={Satellite}
              a="/inventario?estatus=INSTALADO"
              verTexto="Ver equipos instalados"
            />
            <KpiTile
              label="Vehículos sin GPS"
              value={kpis.vehiculosSinGps}
              hint="activos sin rastreador"
              icon={AlertTriangle}
              alerta={kpis.vehiculosSinGps > 0}
              a="/vehiculos?estatus=Activo&gps=SinGps"
              verTexto="Ver cuáles"
            />
            <KpiTile
              label="Mantenimientos abiertos"
              value={kpis.mantenimientosAbiertos}
              hint={kpis.mantenimientosVencidos > 0 ? `${kpis.mantenimientosVencidos} vencidos` : "al día"}
              icon={Wrench}
              alerta={kpis.mantenimientosVencidos > 0}
              a="/mantenimientos"
              verTexto="Ver órdenes"
            />
            <KpiTile
              label="GPS necesitan atención"
              value={kpis.gpsAtencion}
              hint="en reparación, extraviados o de baja"
              icon={PackageX}
              alerta={kpis.gpsAtencion > 0}
              a="/inventario?estatus=EN_REPARACION"
              verTexto="Ver equipos"
            />
            <KpiTile
              label="Cartera vencida"
              // «—» mientras haya vehículos sin inicializar (paso 53): nunca una cifra a medias.
              value={resumenFinanzas && resumenFinanzas.vehiculosSinCalcular > 0 ? "—" : formatMoneda(resumenFinanzas?.totalAdeudado ?? 0)}
              hint={
                resumenFinanzas && resumenFinanzas.vehiculosSinCalcular > 0
                  ? "falta inicializar en Finanzas"
                  : resumenFinanzas && resumenFinanzas.clientesAtrasados > 0
                    ? `${resumenFinanzas.clientesAtrasados} cliente${resumenFinanzas.clientesAtrasados === 1 ? "" : "s"} atrasado${resumenFinanzas.clientesAtrasados === 1 ? "" : "s"}`
                    : "todos al corriente"
              }
              icon={Wallet}
              alerta={(resumenFinanzas?.totalAdeudado ?? 0) > 0 || (resumenFinanzas?.vehiculosSinCalcular ?? 0) > 0}
              a={resumenFinanzas && resumenFinanzas.vehiculosSinCalcular > 0 ? "/finanzas" : "/reportes?tab=estado-cuenta"}
              verTexto={resumenFinanzas && resumenFinanzas.vehiculosSinCalcular > 0 ? "Ir a Finanzas" : "Ver estado de cuenta"}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Radio className="h-4 w-4 text-muted-foreground" />
                  Inventario GPS por estatus
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {dispositivos.length === 0 && <p className="text-sm text-muted-foreground">Aún no hay dispositivos GPS registrados.</p>}
                {ESTATUS_GPS_ORDEN.map((estatus) => {
                  const cantidad = gpsPorEstatus[estatus];
                  const porcentaje = dispositivos.length > 0 ? (cantidad / dispositivos.length) * 100 : 0;
                  return (
                    // Cada renglón lleva a su propio filtro: ver «3 en reparación» y no poder pulsar
                    // para saber CUÁLES era el final del camino en esta pantalla.
                    <Link
                      key={estatus}
                      to={`/inventario?estatus=${estatus}`}
                      className="block space-y-1 rounded-md px-1 py-0.5 transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      aria-label={`Ver los ${cantidad} GPS con estatus ${ESTATUS_GPS_LABELS[estatus]}`}
                    >
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">{ESTATUS_GPS_LABELS[estatus]}</span>
                        <span className="font-medium">{cantidad}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-muted">
                        {/* scaleX y no width: `width` recalcula el layout en cada fotograma; una transformación se
                            queda en el compositor. El origen a la izquierda hace que crezca desde ahí. */}
                        <div
                          className="h-full w-full origin-left rounded-full bg-primary transition-transform duration-normal ease-out"
                          style={{ transform: `scaleX(${porcentaje / 100})` }}
                        />
                      </div>
                    </Link>
                  );
                })}
                <Link to="/reportes" className="inline-flex items-center gap-1 pt-2 text-xs font-medium text-primary hover:underline">
                  Ver inventario completo <ArrowRight className="h-3 w-3" />
                </Link>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <CalendarClock className="h-4 w-4 text-muted-foreground" />
                  Próximos mantenimientos
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {proximosMantenimientos.length === 0 && (
                  <p className="text-sm text-muted-foreground">No hay mantenimientos pendientes ni en proceso.</p>
                )}
                {proximosMantenimientos.map((m) => {
                  const vehiculo = vehiculosPorId.get(m.vehiculoId);
                  const vencido = (m.fechaProgramada?.toMillis() ?? Infinity) < horaCorte;
                  return (
                    <div key={m.id} className="flex items-center justify-between gap-3 border-b pb-2 text-sm last:border-0 last:pb-0">
                      <div className="min-w-0">
                        <div className="font-medium">{vehiculo?.placas ?? "—"}</div>
                        <div className="truncate text-xs text-muted-foreground">{TIPO_SERVICIO_MANTENIMIENTO_LABELS[m.tipoServicio]}</div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="text-xs text-muted-foreground">{formatFecha(m.fechaProgramada)}</span>
                        {vencido && <Badge variant="warning">Vencido</Badge>}
                      </div>
                    </div>
                  );
                })}
                <Link to="/mantenimientos" className="inline-flex items-center gap-1 pt-2 text-xs font-medium text-primary hover:underline">
                  Ver todos los mantenimientos <ArrowRight className="h-3 w-3" />
                </Link>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Actividad reciente de GPS</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {actividadReciente.length === 0 && <p className="text-sm text-muted-foreground">Aún no hay eventos registrados.</p>}
              {actividadReciente.map((h) => {
                const Icono = ICONO_EVENTO[h.tipoEvento] ?? Radio;
                const tecnico = h.tecnicoId ? tecnicosPorId.get(h.tecnicoId) : null;
                const anterior = h.vehiculoAnteriorId ? vehiculosPorId.get(h.vehiculoAnteriorId)?.placas : null;
                const nuevo = h.vehiculoNuevoId ? vehiculosPorId.get(h.vehiculoNuevoId)?.placas : null;
                return (
                  <div key={h.id} className="flex items-start gap-3 border-b pb-3 text-sm last:border-0 last:pb-0">
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted">
                      <Icono className="h-3.5 w-3.5 text-muted-foreground" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">
                        {TIPO_EVENTO_GPS_LABELS[h.tipoEvento]}
                        {(anterior || nuevo) && (
                          <span className="font-normal text-muted-foreground">
                            {" · "}
                            {anterior ?? "stock"} → {nuevo ?? "stock"}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        IMEI {h.imei}
                        {tecnico && ` · ${tecnico.nombre}`}
                      </div>
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground">{formatFechaHora(h.fechaEvento)}</span>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </div>
      )}
    </PageContainer>
  );
}
