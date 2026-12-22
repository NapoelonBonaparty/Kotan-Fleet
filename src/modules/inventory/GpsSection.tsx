import { useCallback, useMemo, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  Car,
  Check,
  Copy,
  History,
  Loader2,
  PackageCheck,
  Pencil,
  Radio,
  SatelliteDish,
  Search,
  SlidersHorizontal,
  Trash2,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";

import { CabeceraTabla, type DireccionOrden } from "@/components/common/CabeceraTabla";
import { CargandoKotan } from "@/components/common/CargandoKotan";
import { ChipsFiltros, type ChipFiltro } from "@/components/common/ChipsFiltros";
import { FilaMostrarMas } from "@/components/common/FilaMostrarMas";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { usePaginacion } from "@/hooks/usePaginacion";
import { useFiltroEnUrl } from "@/hooks/useUrlEstado";
import { cn } from "@/lib/utils";
import { GpsFormDialog } from "@/modules/inventory/GpsFormDialog";
import { GpsHistoryDialog } from "@/modules/inventory/GpsHistoryDialog";
import { GpsStatusDialog } from "@/modules/inventory/GpsStatusDialog";
import type { EstadoFormularioGps, InventarioGps } from "@/modules/inventory/useInventarioGps";
import { eliminarDispositivoGps, marcarQueReporto } from "@/services/gpsService";
import { ESTATUS_GPS_LABELS, MARCAS_GPS, type DispositivoGps, type EstatusGPS } from "@/types";
import { mensajeErrorFirestore } from "@/utils/erroresFirestore";
import { formatFecha, incluyeTexto, normalizarTexto } from "@/utils/format";
import { isStandard15DigitImei } from "@/utils/validators";

const ESTATUS_BADGE_VARIANT: Record<EstatusGPS, "success" | "default" | "warning" | "destructive" | "secondary"> = {
  EN_STOCK: "success",
  INSTALADO: "default",
  EN_REPARACION: "warning",
  BAJA_DEFECTUOSO: "destructive",
  EXTRAVIADO: "secondary",
};

interface GpsSectionProps {
  datos: InventarioGps;
  formulario: EstadoFormularioGps;
  onFormulario: (estado: EstadoFormularioGps) => void;
  /** Qué ofrecer cuando el inventario está vacío. */
  accionesSinEquipos: ReactNode;
}

/** La pestaña GPS del inventario: la lista de equipos con su búsqueda, filtros y acciones. */
export function GpsSection({ datos, formulario, onFormulario, accionesSinEquipos }: GpsSectionProps) {
  const { dispositivos, vehiculos, cargando, vehiculosPorId, usuariosPorId } = datos;

  // Filtros de búsqueda
  /** A la URL igual que en Clientes, Vehículos y Mantenimientos (paso 58): vivían en `useState`
   *  y se perdían al cambiar de pestaña o recargar. */
  const [busqueda, setBusqueda] = useFiltroEnUrl<string>("q", "");
  const [filtroEstatus, setFiltroEstatus] = useFiltroEnUrl<"Todos" | EstatusGPS>("estatus", "Todos");
  const [filtroMarca, setFiltroMarca] = useFiltroEnUrl<string>("marca", "Todas");
  const [ordenClave, setOrdenClave] = useFiltroEnUrl<"" | "imei" | "modelo" | "estatus" | "fecha">("orden", "");
  const [ordenDir, setOrdenDir] = useFiltroEnUrl<DireccionOrden>("dir", "asc");

  // Modales
  const [statusOpen, setStatusOpen] = useState(false);
  const [gpsParaEstatus, setGpsParaEstatus] = useState<DispositivoGps | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [gpsParaHistorial, setGpsParaHistorial] = useState<DispositivoGps | null>(null);
  const [gpsParaEliminar, setGpsParaEliminar] = useState<DispositivoGps | null>(null);
  const [eliminando, setEliminando] = useState(false);

  // Copiado al portapapeles
  const [copiadoId, setCopiadoId] = useState<string | null>(null);

  // Contadores KPI
  const metricas = useMemo(() => {
    const total = dispositivos.length;
    const enStock = dispositivos.filter((d) => d.estatus === "EN_STOCK").length;
    const instalados = dispositivos.filter((d) => d.estatus === "INSTALADO").length;
    const enReparacion = dispositivos.filter((d) => d.estatus === "EN_REPARACION").length;
    const baja = dispositivos.filter((d) => d.estatus === "BAJA_DEFECTUOSO" || d.estatus === "EXTRAVIADO").length;
    return { total, enStock, instalados, enReparacion, baja };
  }, [dispositivos]);

  /** Una sola regla de filtrado, usada por la lista Y por los contadores (patrón del paso 56). */
  const pasaFiltros = useCallback(
    (d: DispositivoGps, omitir?: "estatus" | "marca" | "busqueda") => {
      if (omitir !== "estatus" && filtroEstatus !== "Todos" && d.estatus !== filtroEstatus) return false;
      if (omitir !== "marca" && filtroMarca !== "Todas" && !incluyeTexto(d.marcaModelo, normalizarTexto(filtroMarca))) return false;
      if (omitir === "busqueda") return true;
      const queryText = normalizarTexto(busqueda);
      if (!queryText) return true;

      const vehiculo = d.vehiculoId ? vehiculosPorId.get(d.vehiculoId) : null;
      const tecnico = d.tecnicoResponsableId ? usuariosPorId.get(d.tecnicoResponsableId) : null;

      return (
        incluyeTexto(d.imei, queryText) ||
        incluyeTexto(d.marcaModelo, queryText) ||
        incluyeTexto((d.numeroSerie ?? ""), queryText) ||
        incluyeTexto((d.simCardNumero ?? ""), queryText) ||
        incluyeTexto((d.simCarrier ?? ""), queryText) ||
        incluyeTexto(vehiculo?.placas, queryText) ||
        incluyeTexto(tecnico?.nombre, queryText)
      );
    },
    [busqueda, filtroEstatus, filtroMarca, vehiculosPorId, usuariosPorId],
  );

  const dispositivosFiltrados = useMemo(() => {
    const lista = dispositivos.filter((d) => pasaFiltros(d));
    if (!ordenClave) return lista;
    const signo = ordenDir === "asc" ? 1 : -1;
    const desempate = (a: DispositivoGps, b: DispositivoGps) => a.imei.localeCompare(b.imei, "es");
    return [...lista].sort((a, b) => {
      switch (ordenClave) {
        case "modelo":
          return (a.marcaModelo ?? "").localeCompare(b.marcaModelo ?? "", "es") * signo || desempate(a, b);
        case "estatus":
          return a.estatus.localeCompare(b.estatus, "es") * signo || desempate(a, b);
        case "fecha":
          // Los sin fecha al final SIEMPRE: un equipo sin fecha de ingreso no es "el más viejo".
          return ((a.fechaIngreso?.toMillis() ?? Infinity) - (b.fechaIngreso?.toMillis() ?? Infinity)) * signo || desempate(a, b);
        default:
          return desempate(a, b) * signo;
      }
    });
  }, [dispositivos, pasaFiltros, ordenClave, ordenDir]);

  function contarInv(omitir: "estatus" | "marca", cumple: (d: DispositivoGps) => boolean) {
    return dispositivos.filter((d) => pasaFiltros(d, omitir) && cumple(d)).length;
  }

  function aplicarOrden(clave: string, direccion: DireccionOrden) {
    if (ordenClave === clave && ordenDir === direccion) {
      setOrdenClave("");
      return;
    }
    setOrdenClave(clave as typeof ordenClave);
    setOrdenDir(direccion);
  }

  /** Cuál equipo se está marcando, para no dejar el botón sin señal mientras sube. */
  const [marcandoId, setMarcandoId] = useState<string | null>(null);

  async function marcarReporte(gps: DispositivoGps) {
    setMarcandoId(gps.id);
    try {
      await marcarQueReporto(gps.id);
      toast.success(`${gps.imei} marcado como reportando hoy.`);
    } catch (error) {
      console.error(error);
      toast.error(mensajeErrorFirestore(error, "marcar el reporte del equipo"));
    } finally {
      setMarcandoId(null);
    }
  }

  const chipsActivos: ChipFiltro[] = [
    busqueda ? { campo: "Buscando", valor: busqueda, onQuitar: () => setBusqueda("") } : null,
    filtroEstatus !== "Todos" ? { campo: "Estatus", valor: ESTATUS_GPS_LABELS[filtroEstatus] ?? filtroEstatus, onQuitar: () => setFiltroEstatus("Todos") } : null,
    filtroMarca !== "Todas" ? { campo: "Marca", valor: filtroMarca, onQuitar: () => setFiltroMarca("Todas") } : null,
  ].filter((c): c is ChipFiltro => c !== null);

  /** Se pintan por tandas: la lista completa son decenas de miles de nodos DOM. */
  const pagInventario = usePaginacion(dispositivosFiltrados);

  // Marcas únicas presentes en el inventario para el filtro
  const marcasDisponibles = useMemo(() => {
    const set = new Set<string>();
    dispositivos.forEach((d) => {
      const match = MARCAS_GPS.find((m) => d.marcaModelo.toLowerCase().startsWith(m.toLowerCase()));
      if (match) set.add(match);
      else set.add(d.marcaModelo.split(" ")[0] || "Otro");
    });
    return Array.from(set);
  }, [dispositivos]);

  async function handleConfirmarEliminar() {
    if (!gpsParaEliminar) return;
    setEliminando(true);
    try {
      await eliminarDispositivoGps(gpsParaEliminar);
      toast.success(`GPS ${gpsParaEliminar.imei} eliminado del inventario.`);
      setGpsParaEliminar(null);
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : "No se pudo eliminar el GPS.");
    } finally {
      setEliminando(false);
    }
  }

  function handleCopiarImei(imei: string) {
    navigator.clipboard.writeText(imei);
    setCopiadoId(imei);
    toast.success(`IMEI ${imei} copiado al portapapeles.`);
    setTimeout(() => setCopiadoId(null), 2000);
  }

  return (
    <>
    {/* Tarjetas KPI */}
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      <Card className="p-3 bg-card/60 backdrop-blur-sm border shadow-sm">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-muted-foreground">Total Equipos</span>
          <Radio className="h-4 w-4 text-primary" />
        </div>
        <p className="mt-2 text-2xl font-bold tracking-tight">{metricas.total}</p>
        <p className="text-[11px] text-muted-foreground mt-0.5">En base de datos</p>
      </Card>

      <Card className="p-3 bg-emerald-500/5 border-emerald-500/20 shadow-sm">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">En Stock</span>
          <PackageCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
        </div>
        <p className="mt-2 text-2xl font-bold tracking-tight text-emerald-700 dark:text-emerald-300">
          {metricas.enStock}
        </p>
        <p className="text-[11px] text-emerald-600/80 dark:text-emerald-400/80 mt-0.5">Listos para instalar</p>
      </Card>

      <Card className="p-3 bg-blue-500/5 border-blue-500/20 shadow-sm">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-blue-700 dark:text-blue-400">Instalados</span>
          <Car className="h-4 w-4 text-blue-600 dark:text-blue-400" />
        </div>
        <p className="mt-2 text-2xl font-bold tracking-tight text-blue-700 dark:text-blue-300">
          {metricas.instalados}
        </p>
        <p className="text-[11px] text-blue-600/80 dark:text-blue-400/80 mt-0.5">En vehículos activos</p>
      </Card>

      <Card className="p-3 bg-amber-500/5 border-amber-500/20 shadow-sm">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">En Reparación</span>
          <Wrench className="h-4 w-4 text-amber-600 dark:text-amber-400" />
        </div>
        <p className="mt-2 text-2xl font-bold tracking-tight text-amber-700 dark:text-amber-300">
          {metricas.enReparacion}
        </p>
        <p className="text-[11px] text-amber-600/80 dark:text-amber-400/80 mt-0.5">En revisión técnica</p>
      </Card>

      <Card className="p-3 bg-destructive/5 border-destructive/20 shadow-sm">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-destructive">Bajas / Defectos</span>
          <AlertTriangle className="h-4 w-4 text-destructive" />
        </div>
        <p className="mt-2 text-2xl font-bold tracking-tight text-destructive">
          {metricas.baja}
        </p>
        <p className="text-[11px] text-destructive/80 mt-0.5">Descartados o perdidos</p>
      </Card>
    </div>

    {/* Barra de Filtros y Búsqueda */}
    <Card>
      <CardContent className="p-4 space-y-4">
        <div className="grid gap-3 sm:grid-cols-[1fr_200px_180px]">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              data-busqueda="" title="Atajo: tecla /" placeholder="Buscar por IMEI, modelo, SIM, placas de vehículo o técnico..."
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="pl-9"
            />
            {busqueda && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setBusqueda("")}
                className="area-tactil absolute right-1 top-1/2 -translate-y-1/2 h-7 px-2 text-xs"
              >
                Limpiar
              </Button>
            )}
          </div>

          <Select value={filtroEstatus} onValueChange={(v) => setFiltroEstatus(v as "Todos" | EstatusGPS)}>
            <SelectTrigger aria-label="Filtrar por estatus">
              <SelectValue placeholder="Estatus" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Todos">Todos los estatus</SelectItem>
              {Object.entries(ESTATUS_GPS_LABELS).map(([key, label]) => (
                <SelectItem key={key} value={key}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={filtroMarca} onValueChange={setFiltroMarca}>
            <SelectTrigger aria-label="Filtrar por marca">
              <SelectValue placeholder="Marca" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Todas">Todas las marcas</SelectItem>
              {marcasDisponibles.map((m) => (
                <SelectItem key={m} value={m}>
                  {m}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Lo que se está filtrando, quitable de a uno — mismo componente que los demás módulos. */}
        <ChipsFiltros
          chips={chipsActivos}
          mostrados={dispositivosFiltrados.length}
          total={dispositivos.length}
          onLimpiarTodo={() => {
            setBusqueda("");
            setFiltroEstatus("Todos");
            setFiltroMarca("Todas");
          }}
          sustantivo="equipo"
          className="mb-3"
        />

        {/* Tabla de Dispositivos */}
        <div className="rounded-md border overflow-hidden">
          {/* móvil: IMEI|Estatus|Acciones */}
          <Table className="col-movil-2 col-movil-4 col-tableta-5 col-tableta-6">
            <TableHeader>
              <TableRow className="bg-muted/40">
                {/* Mismo patrón que Clientes, Vehículos y Mantenimientos (paso 58). */}
                <CabeceraTabla titulo="IMEI / Identificador" claveOrden="imei" ordenActivo={ordenClave ? { clave: ordenClave, direccion: ordenDir } : null} onOrdenar={aplicarOrden} />
                <CabeceraTabla
                  titulo="Marca / Modelo"
                  claveOrden="modelo"
                  ordenActivo={ordenClave ? { clave: ordenClave, direccion: ordenDir } : null}
                  onOrdenar={aplicarOrden}
                  etiquetaFiltro="Mostrar solo"
                  valorFiltro={filtroMarca}
                  onFiltrar={setFiltroMarca}
                  opcionesFiltro={[
                    { valor: "Todas", etiqueta: "Todas las marcas", cuantos: contarInv("marca", () => true) },
                    ...marcasDisponibles.map((m: string) => ({
                      valor: m,
                      etiqueta: m,
                      cuantos: contarInv("marca", (d) => incluyeTexto(d.marcaModelo, normalizarTexto(m))),
                    })),
                  ]}
                />
                <CabeceraTabla
                  titulo="Estatus"
                  claveOrden="estatus"
                  ordenActivo={ordenClave ? { clave: ordenClave, direccion: ordenDir } : null}
                  onOrdenar={aplicarOrden}
                  etiquetaFiltro="Mostrar solo"
                  valorFiltro={filtroEstatus}
                  onFiltrar={(v) => setFiltroEstatus(v as "Todos" | EstatusGPS)}
                  opcionesFiltro={[
                    { valor: "Todos", etiqueta: "Todos los estatus", cuantos: contarInv("estatus", () => true) },
                    ...(["EN_STOCK", "INSTALADO", "EN_REPARACION", "BAJA_DEFECTUOSO", "EXTRAVIADO"] as const).map((e) => ({
                      valor: e,
                      etiqueta: ESTATUS_GPS_LABELS[e],
                      cuantos: contarInv("estatus", (d) => d.estatus === e),
                    })),
                  ]}
                />
                <TableHead>Vehículo Asignado</TableHead>
                <TableHead>SIM / Conectividad</TableHead>
                <CabeceraTabla
                  titulo="Fecha Ingreso"
                  claveOrden="fecha"
                  ordenActivo={ordenClave ? { clave: ordenClave, direccion: ordenDir } : null}
                  onOrdenar={aplicarOrden}
                  etiquetaAsc="Más antiguos primero"
                  etiquetaDesc="Más recientes primero"
                />
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {cargando ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <CargandoKotan />
                      <span>Cargando inventario de GPS...</span>
                    </div>
                  </TableCell>
                </TableRow>
              ) : dispositivosFiltrados.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground">
                    {dispositivos.length === 0 ? (
                      <div className="space-y-3">
                        <p>Aún no hay dispositivos GPS registrados en el inventario.</p>
                        <div className="flex justify-center gap-2">{accionesSinEquipos}</div>
                      </div>
                    ) : (
                      "No se encontraron GPS con los filtros seleccionados."
                    )}
                  </TableCell>
                </TableRow>
              ) : (
                pagInventario.visibles.map((gps) => {
                  const vehiculo = gps.vehiculoId ? vehiculosPorId.get(gps.vehiculoId) : null;
                  const esStandard = isStandard15DigitImei(gps.imei);

                  return (
                    <TableRow key={gps.id} className="hover:bg-muted/30">
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-sm font-semibold tracking-tight">{gps.imei}</span>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="area-tactil h-6 w-6 text-muted-foreground hover:text-foreground"
                            onClick={() => handleCopiarImei(gps.imei)}
                            title="Copiar IMEI"
                          >
                            {copiadoId === gps.imei ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </Button>
                          {!esStandard && (
                            <Badge variant="outline" className="text-[10px] px-1 py-0 h-4 text-muted-foreground">
                              Serie/ID
                            </Badge>
                          )}
                        </div>
                        {gps.numeroSerie && (
                          <p className="text-[11px] text-muted-foreground">S/N: {gps.numeroSerie}</p>
                        )}
                      </TableCell>

                      <TableCell>
                        <span className="font-medium text-sm text-foreground">{gps.marcaModelo}</span>
                      </TableCell>

                      <TableCell>
                        <Badge variant={ESTATUS_BADGE_VARIANT[gps.estatus]}>
                          {ESTATUS_GPS_LABELS[gps.estatus]}
                        </Badge>
                      </TableCell>

                      <TableCell>
                        {vehiculo ? (
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5">
                              <Car className="h-3.5 w-3.5 text-primary shrink-0" />
                              <span className="font-mono font-bold text-xs bg-muted px-1.5 py-0.5 rounded">
                                {vehiculo.placas}
                              </span>
                            </div>
                            <p className="text-xs text-muted-foreground">
                              {vehiculo.marca} {vehiculo.modelo} {vehiculo.numeroEconomico ? `(#${vehiculo.numeroEconomico})` : ""}
                            </p>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground italic">Sin vehículo</span>
                        )}
                      </TableCell>

                      <TableCell>
                        {gps.simCardNumero || gps.simCarrier ? (
                          <div className="space-y-0.5 text-xs">
                            {gps.simCarrier && (
                              <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-normal">
                                {gps.simCarrier}
                              </Badge>
                            )}
                            {gps.simCardNumero && (
                              <p className="font-mono text-muted-foreground">{gps.simCardNumero}</p>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground/60">—</span>
                        )}
                      </TableCell>

                      <TableCell className="text-xs text-muted-foreground">
                        <div>{formatFecha(gps.fechaIngreso)}</div>
                        {/*
                          Última revisión CAPTURADA (paso 59). KOTAN Fleet no recibe
                          posiciones: alguien mira la plataforma de rastreo y con este botón
                          deja constancia de que la unidad sí reporta. Es lo que alimenta el
                          reporte «Sin monitoreo», y por eso vive aquí, junto al equipo, y no
                          escondido en el formulario.
                        */}
                        {gps.estatus === "INSTALADO" && (
                          <button
                            type="button"
                            onClick={() => void marcarReporte(gps)}
                            disabled={marcandoId === gps.id}
                            aria-label={
                              gps.ultimaComunicacion
                                ? `Reportó el ${formatFecha(gps.ultimaComunicacion)}. Marcar que reportó hoy`
                                : "Nunca se ha revisado. Marcar que reportó hoy"
                            }
                            className={cn(
                              "mt-1 inline-flex min-h-8 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                              gps.ultimaComunicacion ? "text-muted-foreground" : "border-warning/50 bg-warning/5 text-warning",
                            )}
                          >
                            {marcandoId === gps.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <SatelliteDish className="h-3 w-3" />
                            )}
                            {gps.ultimaComunicacion ? `Reportó ${formatFecha(gps.ultimaComunicacion)}` : "Sin revisar"}
                          </button>
                        )}
                      </TableCell>

                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => {
                              onFormulario({ abierto: true, gps });
                            }}
                            title="Editar GPS"
                          >
                            <Pencil className="h-4 w-4" />
                            <span className="sr-only">Editar</span>
                          </Button>

                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-8 w-8" title="Opciones avanzadas">
                                <SlidersHorizontal className="h-4 w-4" />
                                <span className="sr-only">Opciones</span>
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuLabel>Opciones de GPS</DropdownMenuLabel>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() => {
                                  setGpsParaEstatus(gps);
                                  setStatusOpen(true);
                                }}
                              >
                                <Wrench className="mr-2 h-4 w-4" />
                                Cambiar estatus
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => {
                                  setGpsParaHistorial(gps);
                                  setHistoryOpen(true);
                                }}
                              >
                                <History className="mr-2 h-4 w-4" />
                                Ver historial
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>

                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                            onClick={() => setGpsParaEliminar(gps)}
                            title="Eliminar GPS"
                          >
                            <Trash2 className="h-4 w-4" />
                            <span className="sr-only">Eliminar</span>
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
              <FilaMostrarMas columnas={7} paginacion={pagInventario} que="dispositivos" />
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>

      {/* MODAL: CREAR O EDITAR GPS */}
      <GpsFormDialog
        open={formulario.abierto}
        onOpenChange={(abierto) => onFormulario({ ...formulario, abierto })}
        gps={formulario.gps}
      />

      {/* MODAL: CAMBIAR ESTATUS */}
      <GpsStatusDialog
        open={statusOpen}
        onOpenChange={setStatusOpen}
        gps={gpsParaEstatus}
      />

      {/* MODAL: HISTORIAL DE MOVIMIENTOS */}
      <GpsHistoryDialog
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        gps={gpsParaHistorial}
      />

      {/* DIÁLOGO: CONFIRMAR ELIMINACIÓN DE GPS */}
      <Dialog
        open={!!gpsParaEliminar}
        onOpenChange={(open) => {
          if (!open && !eliminando) setGpsParaEliminar(null);
        }}
      >
        <DialogContent className="max-w-md">
          {gpsParaEliminar && (() => {
            const estaInstalado = Boolean(gpsParaEliminar.vehiculoId);
            const vehiculoAsociado = gpsParaEliminar.vehiculoId
              ? vehiculos.find((v) => v.id === gpsParaEliminar.vehiculoId)
              : null;

            return (
              <>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2 text-destructive">
                    <Trash2 className="h-5 w-5" />
                    <span>Eliminar Dispositivo GPS</span>
                  </DialogTitle>
                  <DialogDescription className="text-left pt-2 space-y-3">
                    <span className="block text-sm text-foreground">
                      ¿Estás seguro de que deseas eliminar el GPS{" "}
                      <span className="font-semibold text-foreground">{gpsParaEliminar.marcaModelo}</span> con IMEI{" "}
                      <span className="font-mono font-semibold text-foreground">{gpsParaEliminar.imei}</span>?
                    </span>

                    {estaInstalado ? (
                      <span className="block rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs space-y-1.5 text-amber-900 dark:text-amber-200">
                        <span className="flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400">
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                          <span>No es posible eliminar: Dispositivo actualmente instalado</span>
                        </span>
                        <span className="block text-muted-foreground">
                          Asignado al vehículo con placas:{" "}
                          <span className="font-mono font-medium text-foreground">
                            {vehiculoAsociado?.placas ?? gpsParaEliminar.vehiculoId}
                          </span>
                        </span>
                        <span className="block text-[11px] text-muted-foreground">
                          Para eliminar este rastreador, primero debes desmontarlo o desvincularlo del vehículo.
                        </span>
                      </span>
                    ) : (
                      <span className="block rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-xs text-muted-foreground">
                        Esta acción eliminará de forma definitiva el registro de este GPS del inventario. Esta acción no se puede deshacer.
                      </span>
                    )}
                  </DialogDescription>
                </DialogHeader>

                <DialogFooter className="gap-2 sm:gap-0 pt-2">
                  <Button variant="outline" onClick={() => setGpsParaEliminar(null)} disabled={eliminando}>
                    {estaInstalado ? "Entendido" : "Cancelar"}
                  </Button>
                  {!estaInstalado && (
                    <Button
                      variant="destructive"
                      onClick={handleConfirmarEliminar}
                      disabled={eliminando}
                      className="gap-1.5"
                    >
                      {eliminando ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Trash2 className="h-4 w-4" />
                      )}
                      <span>Eliminar definitivamente</span>
                    </Button>
                  )}
                </DialogFooter>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
    </>
  );
}
