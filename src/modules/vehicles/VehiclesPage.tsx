import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Car,
  FilterX,
  FolderOpen,
  Link2,
  Loader2,
  Pencil,
  Plus,
  Radio,
  Search,
  Trash2,
  UserRound,
  Wrench,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { CargandoKotan } from "@/components/common/CargandoKotan";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { useExpedienteEnUrl, useFiltroEnUrl } from "@/hooks/useUrlEstado";
import { CabeceraTabla, type DireccionOrden } from "@/components/common/CabeceraTabla";
import { ChipsFiltros, type ChipFiltro } from "@/components/common/ChipsFiltros";
import { PageContainer } from "@/components/layout/PageContainer";
import { BadgeEstatus, type TonoEstatus } from "@/components/common/BadgeEstatus";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FilaMostrarMas } from "@/components/common/FilaMostrarMas";
import { usePaginacion } from "@/hooks/usePaginacion";
import { ClientDetailDialog } from "@/modules/clients/ClientDetailDialog";
import { ClientFormDialog } from "@/modules/clients/ClientFormDialog";
import { GpsAssignDialog } from "@/modules/vehicles/GpsAssignDialog";
import { VehicleDetailDialog } from "@/modules/vehicles/VehicleDetailDialog";
import { VehicleFormDialog } from "@/modules/vehicles/VehicleFormDialog";
import { subscribeClientes } from "@/services/clienteService";
import { subscribeDispositivosGps } from "@/services/gpsService";
import { eliminarVehiculo, setEstatusVehiculo, subscribeVehiculos } from "@/services/vehiculoService";
import { formatMoneda, incluyeTexto, normalizarTexto } from "@/utils/format";
import { TIPO_VEHICULO_LABELS, TIPOS_VEHICULO } from "@/types";
import type { Cliente, DispositivoGps, EstatusVehiculo, TipoVehiculo, Vehiculo } from "@/types";

type FiltroEstatus = "Todos" | EstatusVehiculo;
type FiltroTipo = "Todos" | TipoVehiculo;
type FiltroGps = "Todos" | "ConGps" | "SinGps";
/** Por qué columna se ordena. "" = el orden natural (por placas, como llega del servicio). */
type ClaveOrden = "" | "placas" | "vehiculo" | "cliente" | "cuota" | "estatus";

/** Qué significa cada estatus de vehículo, en el vocabulario del sistema. La forma visual la
 *  decide BadgeEstatus, una sola vez para toda la app. */
const TONO_ESTATUS: Record<EstatusVehiculo, TonoEstatus> = {
  Activo: "activo",
  Inactivo: "inactivo",
  "En Taller": "atencion",
};

export default function VehiclesPage() {
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [dispositivos, setDispositivos] = useState<DispositivoGps[]>([]);
  const [cargando, setCargando] = useState(true);

  // Filtros con valor por defecto "Todos"
  // Filtros en la URL: sobreviven a ir y volver y a recargar. Ver src/hooks/useUrlEstado.ts.
  const [busqueda, setBusqueda] = useFiltroEnUrl<string>("q", "");
  const [filtroEstatus, setFiltroEstatus] = useFiltroEnUrl<FiltroEstatus>("estatus", "Todos");
  const [filtroTipo, setFiltroTipo] = useFiltroEnUrl<FiltroTipo>("tipo", "Todos");
  const [filtroGps, setFiltroGps] = useFiltroEnUrl<FiltroGps>("gps", "Todos");
  /** Orden por columna, en la URL igual que los filtros (paso 58, mismo patrón que Clientes). */
  const [ordenClave, setOrdenClave] = useFiltroEnUrl<ClaveOrden>("orden", "");
  const [ordenDir, setOrdenDir] = useFiltroEnUrl<DireccionOrden>("dir", "asc");

  // Modales
  const [dialogAbierto, setDialogAbierto] = useState(false);
  /** true cuando el formulario de unidad se abrió desde el expediente de un cliente (paso 61). */
  const [editandoDesdeExpediente, setEditandoDesdeExpediente] = useState(false);
  const [vehiculoEditando, setVehiculoEditando] = useState<Vehiculo | null>(null);
  /** Expedientes en la URL: `?expediente=<vehiculo>` y `?cliente=<cliente>`. Los dos se resuelven
   *  contra las listas vivas, así que dejan de ser fotos congeladas. */
  const expediente = useExpedienteEnUrl(vehiculos);
  const vehiculoViendoDetalle = expediente.seleccionado;
  const expedienteCliente = useExpedienteEnUrl(clientes, "cliente");
  const clienteViendoDetalle = expedienteCliente.seleccionado;
  /** Edición del cliente desde el expediente del vehículo (antes esto era un botón muerto). */
  const [clienteEditando, setClienteEditando] = useState<Cliente | null>(null);
  const [formClienteAbierto, setFormClienteAbierto] = useState(false);
  const [gpsDialogAbierto, setGpsDialogAbierto] = useState(false);
  const [vehiculoParaGps, setVehiculoParaGps] = useState<Vehiculo | null>(null);
  const [vehiculoParaEliminar, setVehiculoParaEliminar] = useState<Vehiculo | null>(null);
  const [vehiculoParaEstatus, setVehiculoParaEstatus] = useState<Vehiculo | null>(null);
  const [cambiandoEstatus, setCambiandoEstatus] = useState(false);
  const [eliminando, setEliminando] = useState(false);

  useEffect(() => {
    const unsubVehiculos = subscribeVehiculos(
      (data) => {
        setVehiculos(data);
        setCargando(false);
      },
      (error) => {
        console.error(error);
        toast.error("No se pudo cargar la lista de vehículos.");
        setCargando(false);
      }
    );
    const unsubClientes = subscribeClientes(setClientes, (error) => console.error(error));
    const unsubGps = subscribeDispositivosGps(setDispositivos, (error) => console.error(error));
    return () => {
      unsubVehiculos();
      unsubClientes();
      unsubGps();
    };
  }, []);

  const clientesPorId = useMemo(() => new Map(clientes.map((c) => [c.id, c])), [clientes]);
  const dispositivosPorId = useMemo(() => new Map(dispositivos.map((d) => [d.id, d])), [dispositivos]);

  /** A qué vehículos se puede mover directo un GPS instalado: los que hoy no tienen ninguno.
   *  Se excluye el vehículo abierto (moverlo a sí mismo no es un movimiento) y los inactivos. */
  const destinosSinGps = useMemo(
    () =>
      vehiculos
        .filter((v) => !v.gpsId && v.id !== vehiculoParaGps?.id && v.estatus !== "Inactivo")
        .map((v) => {
          const duenio = clientesPorId.get(v.clienteId);
          return {
            id: v.id,
            etiqueta: `${v.placas} — ${v.marca} ${v.modelo}${duenio ? ` · ${duenio.nombreCompleto}` : ""}`,
          };
        }),
    [vehiculos, vehiculoParaGps, clientesPorId],
  );
  const clientesActivos = useMemo(() => clientes.filter((c) => c.estatus === "Activo"), [clientes]);

  // Estadísticas para KPI Pills
  const stats = useMemo(() => {
    const total = vehiculos.length;
    const activos = vehiculos.filter((v) => v.estatus === "Activo").length;
    const enTaller = vehiculos.filter((v) => v.estatus === "En Taller").length;
    const inactivos = vehiculos.filter((v) => v.estatus === "Inactivo").length;
    const conGps = vehiculos.filter((v) => Boolean(v.gpsId)).length;
    const sinGps = total - conGps;

    return { total, activos, enTaller, inactivos, conGps, sinGps };
  }, [vehiculos]);

  const hayFiltrosActivos =
    busqueda !== "" || filtroEstatus !== "Todos" || filtroTipo !== "Todos" || filtroGps !== "Todos";

  function limpiarFiltros() {
    setBusqueda("");
    setFiltroEstatus("Todos");
    setFiltroTipo("Todos");
    setFiltroGps("Todos");
  }

  /**
   * ¿Este vehículo pasa los filtros? Fuera del useMemo a propósito, igual que en Clientes (paso
   * 56): la usan la lista Y los contadores de cada opción. Si estuviera duplicada, un cambio en
   * la regla dejaría los números mintiendo.
   *
   * `omitir` deja fuera un filtro para contar por facetas: cuántos habría en «Taxi» se calcula
   * aplicando todos los demás filtros PERO no el de tipo — si no, la opción no elegida contaría
   * cero siempre.
   */
  const pasaFiltros = useCallback(
    (v: Vehiculo, omitir?: "estatus" | "tipo" | "gps" | "cuota" | "busqueda") => {
      if (omitir !== "estatus" && filtroEstatus !== "Todos" && v.estatus !== filtroEstatus) return false;
      if (omitir !== "tipo" && filtroTipo !== "Todos" && v.tipoVehiculo !== filtroTipo) return false;
      if (omitir !== "gps") {
        if (filtroGps === "ConGps" && !v.gpsId) return false;
        if (filtroGps === "SinGps" && v.gpsId) return false;
      }

      if (omitir === "busqueda") return true;
      const texto = normalizarTexto(busqueda);
      if (!texto) return true;
      const cliente = clientesPorId.get(v.clienteId);
      const gps = v.gpsId ? dispositivosPorId.get(v.gpsId) : null;

      return (
        incluyeTexto(v.placas, texto) ||
        incluyeTexto(v.marca, texto) ||
        incluyeTexto(v.modelo, texto) ||
        v.anio.toString().includes(texto) ||
        incluyeTexto((v.numeroEconomico ?? ""), texto) ||
        incluyeTexto((v.numeroSerieVin ?? ""), texto) ||
        incluyeTexto((v.color ?? ""), texto) ||
        incluyeTexto((cliente?.nombreCompleto ?? ""), texto) ||
        incluyeTexto((cliente?.empresaRazonSocial ?? ""), texto) ||
        (gps?.imei ?? "").includes(texto)
      );
    },
    [busqueda, filtroEstatus, filtroTipo, filtroGps, clientesPorId, dispositivosPorId],
  );

  const vehiculosFiltrados = useMemo(() => {
    const lista = vehiculos.filter((v) => pasaFiltros(v));
    if (!ordenClave) return lista;

    const signo = ordenDir === "asc" ? 1 : -1;
    const nombreCliente = (v: Vehiculo) => clientesPorId.get(v.clienteId)?.nombreCompleto ?? "";
    // Segundo criterio SIEMPRE por placas: sin él, dos unidades con la misma cuota (o del mismo
    // cliente) se barajan en cada render y la lista "salta" sola.
    const porPlacas = (a: Vehiculo, b: Vehiculo) => a.placas.localeCompare(b.placas, "es");

    return [...lista].sort((a, b) => {
      switch (ordenClave) {
        case "vehiculo":
          return `${a.marca} ${a.modelo}`.localeCompare(`${b.marca} ${b.modelo}`, "es") * signo || porPlacas(a, b);
        case "cliente":
          return nombreCliente(a).localeCompare(nombreCliente(b), "es") * signo || porPlacas(a, b);
        case "cuota":
          // Sin cuota cuenta como 0: las unidades que no facturan quedan juntas en un extremo,
          // que es justo lo que se busca al ordenar por dinero.
          return ((a.cuotaMensual ?? 0) - (b.cuotaMensual ?? 0)) * signo || porPlacas(a, b);
        case "estatus":
          return a.estatus.localeCompare(b.estatus, "es") * signo || porPlacas(a, b);
        default:
          return porPlacas(a, b) * signo;
      }
    });
  }, [vehiculos, pasaFiltros, ordenClave, ordenDir, clientesPorId]);

  /** Cuántos vehículos quedarían con cada opción, contando los demás filtros pero no el propio. */
  function contar(omitir: "estatus" | "tipo" | "gps", cumple: (v: Vehiculo) => boolean) {
    return vehiculos.filter((v) => pasaFiltros(v, omitir) && cumple(v)).length;
  }

  /** Elegir orden desde una cabecera. Repetir la misma opción lo QUITA. */
  function aplicarOrden(clave: string, direccion: DireccionOrden) {
    if (ordenClave === clave && ordenDir === direccion) {
      setOrdenClave("");
      return;
    }
    setOrdenClave(clave as ClaveOrden);
    setOrdenDir(direccion);
  }

  /** Lo que está filtrando ahora, para pintarlo como chips quitables uno por uno. */
  const chipsActivos: ChipFiltro[] = [
    busqueda ? { campo: "Buscando", valor: busqueda, onQuitar: () => setBusqueda("") } : null,
    filtroEstatus !== "Todos" ? { campo: "Estatus", valor: filtroEstatus, onQuitar: () => setFiltroEstatus("Todos") } : null,
    filtroTipo !== "Todos" ? { campo: "Tipo", valor: filtroTipo, onQuitar: () => setFiltroTipo("Todos") } : null,
    filtroGps !== "Todos" ? { campo: "GPS", valor: filtroGps === "ConGps" ? "Con rastreador" : "Sin rastreador", onQuitar: () => setFiltroGps("Todos") } : null,
  ].filter((c): c is ChipFiltro => c !== null);

  /** Se pintan por tandas: la lista completa son decenas de miles de nodos DOM. */
  const pagVehiculos = usePaginacion(vehiculosFiltrados);

  function abrirNuevo() {
    setEditandoDesdeExpediente(false);
    setVehiculoEditando(null);
    setDialogAbierto(true);
  }

  function abrirEditar(vehiculo: Vehiculo) {
    setVehiculoEditando(vehiculo);
    setDialogAbierto(true);
  }

  function abrirDetalle(vehiculo: Vehiculo) {
    expediente.abrir(vehiculo);
  }

  function abrirGps(vehiculo: Vehiculo) {
    setVehiculoParaGps(vehiculo);
    setGpsDialogAbierto(true);
  }

  /** El botón CICLA entre tres estados (Activo → Inactivo → En Taller → Activo). Sin confirmación,
   *  un doble clic te dejaba dos estados más adelante, en uno que no querías, y sin forma de notarlo
   *  más que leyendo el badge. Ahora se anuncia a dónde va y se bloquea el segundo clic. */
  function siguienteEstatus(actual: EstatusVehiculo): EstatusVehiculo {
    return actual === "Activo" ? "Inactivo" : actual === "Inactivo" ? "En Taller" : "Activo";
  }

  async function toggleEstatus(vehiculo: Vehiculo) {
    const nuevo = siguienteEstatus(vehiculo.estatus);
    setCambiandoEstatus(true);
    try {
      await setEstatusVehiculo(vehiculo.id, nuevo);
      toast.success(`Estatus cambiado a ${nuevo}.`);
      setVehiculoParaEstatus(null);
    } catch (error) {
      console.error(error);
      toast.error("No se pudo actualizar el estatus del vehículo.");
    } finally {
      setCambiandoEstatus(false);
    }
  }

  async function handleConfirmarEliminar() {
    if (!vehiculoParaEliminar) return;
    setEliminando(true);
    try {
      await eliminarVehiculo(vehiculoParaEliminar);
      toast.success(`Vehículo con placas ${vehiculoParaEliminar.placas} eliminado.`);
      setVehiculoParaEliminar(null);
    } catch (error) {
      console.error("Error al eliminar vehículo:", error);
      toast.error("No se pudo eliminar el vehículo.");
    } finally {
      setEliminando(false);
    }
  }

  return (
    <PageContainer
      title="Vehículos"
      description="Parque vehicular, asignaciones de clientes y rastreadores GPS instalados."
      actions={
        <Button size="sm" onClick={abrirNuevo} className="gap-1.5">
          <Plus className="h-4 w-4" />
          <span>Nuevo vehículo</span>
        </Button>
      }
    >
      {/* Resumen Rápido / KPI Pills Interactivos */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 mb-4">
        <button
          type="button"
          onClick={() => {
            setFiltroEstatus("Todos");
            setFiltroTipo("Todos");
            setFiltroGps("Todos");
          }}
          className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
            filtroEstatus === "Todos" && filtroTipo === "Todos" && filtroGps === "Todos"
              ? "bg-primary/10 border-primary shadow-sm"
              : "bg-card hover:bg-muted/50"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Total</span>
            <Car className="h-4 w-4 text-muted-foreground" />
          </div>
          <p className="text-xl font-bold mt-1">{stats.total}</p>
          <p className="text-[10px] text-muted-foreground">Flota registrada</p>
        </button>

        <button
          type="button"
          onClick={() => setFiltroEstatus("Activo")}
          className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
            filtroEstatus === "Activo"
              ? "bg-emerald-500/10 border-emerald-500 shadow-sm"
              : "bg-card hover:bg-muted/50"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
              Activos
            </span>
            <div className="h-2 w-2 rounded-full bg-success" />
          </div>
          <p className="text-xl font-bold mt-1 text-emerald-700 dark:text-emerald-400">{stats.activos}</p>
          <p className="text-[10px] text-muted-foreground">En circulación</p>
        </button>

        <button
          type="button"
          onClick={() => setFiltroGps("ConGps")}
          className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
            filtroGps === "ConGps"
              ? "bg-blue-500/10 border-blue-500 shadow-sm"
              : "bg-card hover:bg-muted/50"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-blue-700 dark:text-blue-400 uppercase tracking-wider">
              Con GPS
            </span>
            <Radio className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          </div>
          <p className="text-xl font-bold mt-1 text-blue-700 dark:text-blue-400">{stats.conGps}</p>
          <p className="text-[10px] text-muted-foreground">Rastreador activo</p>
        </button>

        <button
          type="button"
          onClick={() => setFiltroGps("SinGps")}
          className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
            filtroGps === "SinGps"
              ? "bg-amber-500/10 border-amber-500 shadow-sm"
              : "bg-card hover:bg-muted/50"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
              Sin GPS
            </span>
            <Link2 className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="text-xl font-bold mt-1 text-amber-700 dark:text-amber-400">{stats.sinGps}</p>
          <p className="text-[10px] text-muted-foreground">Instalación pendiente</p>
        </button>

        <button
          type="button"
          onClick={() => setFiltroEstatus("En Taller")}
          className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
            filtroEstatus === "En Taller"
              ? "bg-amber-500/10 border-amber-500 shadow-sm"
              : "bg-card hover:bg-muted/50"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
              En Taller
            </span>
            <Wrench className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="text-xl font-bold mt-1 text-amber-700 dark:text-amber-400">{stats.enTaller}</p>
          <p className="text-[10px] text-muted-foreground">Mantenimiento</p>
        </button>

        <button
          type="button"
          onClick={() => setFiltroEstatus("Inactivo")}
          className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
            filtroEstatus === "Inactivo"
              ? "bg-rose-500/10 border-rose-500 shadow-sm"
              : "bg-card hover:bg-muted/50"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-rose-700 dark:text-rose-400 uppercase tracking-wider">
              Inactivos
            </span>
            <div className="h-2 w-2 rounded-full bg-rose-500" />
          </div>
          <p className="text-xl font-bold mt-1 text-rose-700 dark:text-rose-400">{stats.inactivos}</p>
          <p className="text-[10px] text-muted-foreground">Bajas o pausados</p>
        </button>
      </div>

      <Card>
        <CardContent className="space-y-4 pt-6">
          {/* Barra de Filtros Inteligentes */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            {/* Buscador General */}
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                data-busqueda="" title="Atajo: tecla /" placeholder="Buscar por placa, marca, modelo, VIN, eco, cliente o IMEI…"
                className="pl-9 pr-8"
              />
              {busqueda && (
                <button
                  type="button"
                  onClick={() => setBusqueda("")}
                  aria-label="Limpiar la búsqueda" title="Limpiar la búsqueda (Esc)"
                  className="area-tactil absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-0.5"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* Selectores de Filtro */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Filtro 1: Estatus */}
              <div className="w-full sm:w-auto">
                <Select value={filtroEstatus} onValueChange={(v) => setFiltroEstatus(v as FiltroEstatus)}>
                  <SelectTrigger className="w-full sm:w-36 text-xs">
                    <SelectValue placeholder="Estatus" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Todos">Todos los estatus</SelectItem>
                    <SelectItem value="Activo">Solo Activos</SelectItem>
                    <SelectItem value="En Taller">En Taller</SelectItem>
                    <SelectItem value="Inactivo">Solo Inactivos</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Filtro 2: Tipo de Vehículo */}
              <div className="w-full sm:w-auto">
                <Select value={filtroTipo} onValueChange={(v) => setFiltroTipo(v as FiltroTipo)}>
                  <SelectTrigger className="w-full sm:w-36 text-xs">
                    <SelectValue placeholder="Tipo" />
                  </SelectTrigger>
                  <SelectContent>
                    {/* Se generan desde TIPOS_VEHICULO: antes eran nueve opciones escritas a mano y
                        ocho de ellas no existían en los datos, así que vaciaban la tabla. */}
                    <SelectItem value="Todos">Todos los tipos</SelectItem>
                    {TIPOS_VEHICULO.map((t) => (
                      <SelectItem key={t} value={t}>
                        {TIPO_VEHICULO_LABELS[t]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Filtro 3: Estado de GPS */}
              <div className="w-full sm:w-auto">
                <Select value={filtroGps} onValueChange={(v) => setFiltroGps(v as FiltroGps)}>
                  <SelectTrigger className="w-full sm:w-40 text-xs">
                    <SelectValue placeholder="Rastreo GPS" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Todos">Todos los vehículos</SelectItem>
                    <SelectItem value="ConGps">Con GPS instalado</SelectItem>
                    <SelectItem value="SinGps">Sin GPS instalado</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Botón para Limpiar Filtros */}
              {hayFiltrosActivos && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={limpiarFiltros}
                  className="h-9 px-2.5 text-xs gap-1 text-muted-foreground hover:text-foreground"
                  title="Restablecer todos los filtros"
                >
                  <FilterX className="h-3.5 w-3.5" />
                  <span>Limpiar</span>
                </Button>
              )}
            </div>
          </div>

          {/* Lo que se está filtrando, quitable de a uno — mismo componente que Clientes (paso 58). */}
          <div className="mb-3">
            <ChipsFiltros
              chips={chipsActivos}
              mostrados={vehiculosFiltrados.length}
              total={vehiculos.length}
              onLimpiarTodo={limpiarFiltros}
              sustantivo="vehículo"
            />
          </div>

          {/* Tabla de Vehículos Enriquecida */}
          <div className="rounded-md border overflow-hidden">
            {/* móvil: Placa|Estatus|Acciones */}
            <Table className="col-movil-2 col-movil-3 col-tableta-4 col-tableta-5">
              <TableHeader>
                <TableRow className="bg-muted/40">
                  {/* Mismas cabeceras con menú que Clientes (paso 58): ordenar arriba, filtrar
                      abajo, y los contadores calculados por facetas. Un patrón, dos módulos. */}
                  <CabeceraTabla
                    titulo="Placa / Matrícula"
                    claveOrden="placas"
                    ordenActivo={ordenClave ? { clave: ordenClave, direccion: ordenDir } : null}
                    onOrdenar={aplicarOrden}
                  />
                  <CabeceraTabla
                    titulo="Vehículo y Tipo"
                    claveOrden="vehiculo"
                    ordenActivo={ordenClave ? { clave: ordenClave, direccion: ordenDir } : null}
                    onOrdenar={aplicarOrden}
                    etiquetaFiltro="Mostrar solo"
                    valorFiltro={filtroTipo}
                    onFiltrar={(v) => setFiltroTipo(v as FiltroTipo)}
                    opcionesFiltro={[
                      { valor: "Todos", etiqueta: "Todos los tipos", cuantos: contar("tipo", () => true) },
                      ...TIPOS_VEHICULO.map((t) => ({
                        valor: t,
                        etiqueta: TIPO_VEHICULO_LABELS[t],
                        cuantos: contar("tipo", (v) => v.tipoVehiculo === t),
                      })),
                    ]}
                  />
                  <CabeceraTabla
                    titulo="Propietario / Cliente"
                    claveOrden="cliente"
                    ordenActivo={ordenClave ? { clave: ordenClave, direccion: ordenDir } : null}
                    onOrdenar={aplicarOrden}
                  />
                  <CabeceraTabla
                    titulo="Rastreador GPS"
                    etiquetaFiltro="Mostrar solo"
                    valorFiltro={filtroGps}
                    onFiltrar={(v) => setFiltroGps(v as FiltroGps)}
                    opcionesFiltro={[
                      { valor: "Todos", etiqueta: "Con y sin rastreador", cuantos: contar("gps", () => true) },
                      { valor: "ConGps", etiqueta: "Con rastreador", cuantos: contar("gps", (v) => !!v.gpsId) },
                      { valor: "SinGps", etiqueta: "Sin rastreador", cuantos: contar("gps", (v) => !v.gpsId) },
                    ]}
                  />
                  <CabeceraTabla
                    titulo="Cuota Mensual"
                    claveOrden="cuota"
                    ordenActivo={ordenClave ? { clave: ordenClave, direccion: ordenDir } : null}
                    onOrdenar={aplicarOrden}
                    etiquetaAsc="De menor a mayor"
                    etiquetaDesc="De mayor a menor"
                  />
                  <CabeceraTabla
                    titulo="Estatus"
                    claveOrden="estatus"
                    ordenActivo={ordenClave ? { clave: ordenClave, direccion: ordenDir } : null}
                    onOrdenar={aplicarOrden}
                    etiquetaAsc="Activos primero"
                    etiquetaDesc="Inactivos primero"
                    etiquetaFiltro="Mostrar solo"
                    valorFiltro={filtroEstatus}
                    onFiltrar={(v) => setFiltroEstatus(v as FiltroEstatus)}
                    opcionesFiltro={[
                      { valor: "Todos", etiqueta: "Todos los estatus", cuantos: contar("estatus", () => true) },
                      { valor: "Activo", etiqueta: "Solo activos", cuantos: contar("estatus", (v) => v.estatus === "Activo") },
                      { valor: "En Taller", etiqueta: "Solo en taller", cuantos: contar("estatus", (v) => v.estatus === "En Taller") },
                      { valor: "Inactivo", etiqueta: "Solo inactivos", cuantos: contar("estatus", (v) => v.estatus === "Inactivo") },
                    ]}
                  />
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {cargando && (
                  <TableRow>
                    <TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                      <CargandoKotan tamano="sm" />
                    </TableCell>
                  </TableRow>
                )}
                {!cargando && vehiculosFiltrados.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground space-y-2">
                      <p className="font-medium">
                        {hayFiltrosActivos
                          ? "No se encontraron vehículos con los filtros aplicados."
                          : "Aún no hay vehículos registrados en el sistema."}
                      </p>
                      {hayFiltrosActivos && (
                        <Button variant="outline" size="sm" onClick={limpiarFiltros} className="text-xs">
                          Mostrar todos los vehículos
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                )}
                {!cargando &&
                  pagVehiculos.visibles.map((vehiculo) => {
                    const cliente = clientesPorId.get(vehiculo.clienteId);
                    const gps = vehiculo.gpsId ? dispositivosPorId.get(vehiculo.gpsId) : null;

                    return (
                      <TableRow key={vehiculo.id} className="hover:bg-muted/30">
                        {/* Columna Placa Clicable */}
                        <TableCell>
                          <button
                            type="button"
                            onClick={() => abrirDetalle(vehiculo)}
                            title="Ver expediente del vehículo"
                            className="-m-1 flex cursor-pointer items-center gap-2 rounded-md p-1 text-left transition-colors hover:bg-accent"
                          >
                            <span className="font-mono font-black text-xs bg-muted px-2 py-1 rounded border shadow-xs tracking-wider text-foreground">
                              {vehiculo.placas}
                            </span>
                          </button>
                        </TableCell>

                        {/* Columna Vehículo y Tipo */}
                        <TableCell className="text-xs">
                          <div className="font-semibold text-foreground">
                            {vehiculo.marca} {vehiculo.modelo}
                          </div>
                          <div className="flex items-center gap-1.5 text-muted-foreground mt-0.5">
                            <span className="font-mono">{vehiculo.anio}</span>
                            <span>·</span>
                            <span>{TIPO_VEHICULO_LABELS[vehiculo.tipoVehiculo]}</span>
                            {vehiculo.numeroEconomico && (
                              <>
                                <span>·</span>
                                <span className="font-medium text-primary">Eco. #{vehiculo.numeroEconomico}</span>
                              </>
                            )}
                          </div>
                        </TableCell>

                        {/* Columna Cliente */}
                        <TableCell className="text-xs">
                          {cliente ? (
                            <button
                              type="button"
                              onClick={() => expedienteCliente.abrir(cliente)}
                              className="text-left font-medium text-foreground hover:underline hover:text-primary transition-colors flex items-center gap-1"
                              title="Ver expediente de este cliente"
                            >
                              <UserRound className="h-3 w-3 text-muted-foreground shrink-0" />
                              <span className="truncate max-w-[170px]">{cliente.nombreCompleto}</span>
                            </button>
                          ) : (
                            <span className="text-muted-foreground italic">—</span>
                          )}
                          {cliente?.empresaRazonSocial && (
                            <p className="text-[10px] text-muted-foreground truncate max-w-[170px]">
                              {cliente.empresaRazonSocial}
                            </p>
                          )}
                        </TableCell>

                        {/* Columna Rastreador GPS */}
                        <TableCell>
                          <button
                            type="button"
                            onClick={() => abrirGps(vehiculo)}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-dashed px-2 py-1 text-xs hover:bg-accent transition-colors"
                            title={gps ? "Ver / reasignar GPS" : "Asignar rastreador GPS"}
                          >
                            {gps ? (
                              <>
                                <Radio className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                <span className="font-mono font-semibold text-foreground">{gps.imei}</span>
                              </>
                            ) : (
                              <>
                                <Link2 className="h-3.5 w-3.5 text-muted-foreground" />
                                <span className="text-muted-foreground font-medium">Asignar GPS</span>
                              </>
                            )}
                          </button>
                        </TableCell>

                        {/* Columna Cuota Mensual */}
                        <TableCell className="text-xs font-mono font-medium">
                          {vehiculo.cuotaMensual ? (
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                              {formatMoneda(vehiculo.cuotaMensual)}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>

                        {/* Columna Estatus */}
                        <TableCell>
                          <button
                            type="button"
                            onClick={() => setVehiculoParaEstatus(vehiculo)}
                            disabled={cambiandoEstatus}
                            className="cursor-pointer"
                            title="Haz clic para alternar estatus"
                          >
                            <BadgeEstatus
                              texto={vehiculo.estatus}
                              tono={TONO_ESTATUS[vehiculo.estatus]}
                            />
                          </button>
                        </TableCell>

                        {/* Columna Acciones */}
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 px-2 text-xs gap-1.5 text-primary hover:bg-primary/10"
                              onClick={() => abrirDetalle(vehiculo)}
                              title="Ver expediente completo del vehículo"
                            >
                              <FolderOpen className="h-4 w-4" />
                              <span className="sr-only sm:not-sr-only">Expediente</span>
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => abrirEditar(vehiculo)}
                              title="Editar vehículo"
                              className="h-8 w-8"
                            >
                              <Pencil className="h-4 w-4" />
                              <span className="sr-only">Editar</span>
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => setVehiculoParaEliminar(vehiculo)}
                              title="Eliminar vehículo"
                              className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                            >
                              <Trash2 className="h-4 w-4" />
                              <span className="sr-only">Eliminar</span>
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                <FilaMostrarMas columnas={7} paginacion={pagVehiculos} que="vehículos" />
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <VehicleFormDialog
        open={dialogAbierto}
        onOpenChange={(abierto) => {
          setDialogAbierto(abierto);
          if (!abierto) setEditandoDesdeExpediente(false);
        }}
        vehiculo={vehiculoEditando}
        clientes={clientesActivos}
        porEncima={editandoDesdeExpediente}
      />

      <VehicleDetailDialog
        vehiculo={vehiculoViendoDetalle}
        cliente={vehiculoViendoDetalle ? (clientesPorId.get(vehiculoViendoDetalle.clienteId) ?? null) : null}
        gps={
          vehiculoViendoDetalle?.gpsId
            ? (dispositivosPorId.get(vehiculoViendoDetalle.gpsId) ?? null)
            : null
        }
        open={!!vehiculoViendoDetalle}
        onOpenChange={(open) => !open && expediente.cerrar()}
        onEditar={(v) => {
          expediente.cerrar();
          abrirEditar(v);
        }}
        onAsignarGps={(v) => {
          expediente.cerrar();
          abrirGps(v);
        }}
        onVerCliente={(c) => {
          expediente.cerrar();
          expedienteCliente.abrir(c);
        }}
        onEliminar={(v) => {
          expediente.cerrar();
          setVehiculoParaEliminar(v);
        }}
      />

      <ClientDetailDialog
        cliente={clienteViendoDetalle}
        open={!!clienteViendoDetalle}
        onOpenChange={(open) => !open && expedienteCliente.cerrar()}
        onEditar={(c) => {
          // ANTES esto solo hacía `setClienteViendoDetalle(null)`: los dos botones que alimenta
          // —«Editar Datos» arriba y «Editar cliente» en el pie— cerraban el expediente y no abrían
          // nada. Se pulsaba Editar, todo desaparecía, y parecía que la app se había colgado.
          expedienteCliente.cerrar();
          setClienteEditando(c);
          setFormClienteAbierto(true);
        }}
        onVerVehiculo={(v) => {
          // Se queda dentro de Vehículos: del expediente del cliente al de su unidad, sin salir.
          expedienteCliente.cerrar();
          expediente.abrir(v);
        }}
        onEditarVehiculo={(v) => {
          // Paso 61: el expediente del cliente se queda ABIERTO detrás; el formulario se apila
          // encima y cancelar dice «Regresar al expediente». Cerrar el formulario = volver.
          setEditandoDesdeExpediente(true);
          abrirEditar(v);
        }}
      />

      {/* El formulario de cliente también vive aquí para que editar desde el expediente de un
          vehículo no obligue a cambiar de módulo. Al cerrarlo se regresa al expediente del cliente,
          que es de donde se venía. */}
      <ClientFormDialog
        open={formClienteAbierto}
        onOpenChange={(abierto) => {
          setFormClienteAbierto(abierto);
          if (!abierto && clienteEditando) {
            const volverA = clienteEditando.id;
            setClienteEditando(null);
            expedienteCliente.abrir({ id: volverA });
          }
        }}
        cliente={clienteEditando}
      />

      <GpsAssignDialog
        open={gpsDialogAbierto}
        onOpenChange={setGpsDialogAbierto}
        vehiculo={vehiculoParaGps}
        gpsInstalado={vehiculoParaGps?.gpsId ? (dispositivosPorId.get(vehiculoParaGps.gpsId) ?? null) : null}
        vehiculosDestino={destinosSinGps}
      />

      {/* Diálogo de confirmación para eliminar vehículo */}
      <Dialog
        open={!!vehiculoParaEliminar}
        onOpenChange={(open) => {
          if (!open && !eliminando) setVehiculoParaEliminar(null);
        }}
      >
        <DialogContent className="max-w-md">
          {vehiculoParaEliminar && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-destructive">
                  <Trash2 className="h-5 w-5" />
                  <span>Eliminar Vehículo</span>
                </DialogTitle>
                <DialogDescription className="text-left pt-2 space-y-3">
                  <span className="block text-sm text-foreground">
                    ¿Estás seguro de que deseas eliminar el vehículo con placas{" "}
                    <span className="font-semibold font-mono text-foreground">{vehiculoParaEliminar.placas}</span>{" "}
                    ({vehiculoParaEliminar.marca} {vehiculoParaEliminar.modelo} {vehiculoParaEliminar.anio})?
                  </span>

                  {vehiculoParaEliminar.gpsId ? (
                    <span className="block rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs space-y-1 text-amber-900 dark:text-amber-200">
                      <span className="flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        <span>Rastreador GPS instalado detectado</span>
                      </span>
                      <span className="block text-muted-foreground">
                        Al eliminar el vehículo, el rastreador GPS se desvinculará de forma segura y volverá a estar disponible en el inventario (<span className="font-semibold">EN_STOCK</span>).
                      </span>
                    </span>
                  ) : (
                    <span className="block rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-xs text-muted-foreground">
                      Esta acción eliminará de forma irreversible este vehículo y su historial de la plataforma.
                    </span>
                  )}
                  <span className="block text-xs text-muted-foreground">
                    Si tiene pagos registrados, se conservan en Finanzas y siguen contando como dinero cobrado.
                  </span>
                </DialogDescription>
              </DialogHeader>

              <DialogFooter className="gap-2 sm:gap-0 pt-2">
                <Button
                  variant="outline"
                  onClick={() => setVehiculoParaEliminar(null)}
                  disabled={eliminando}
                >
                  Cancelar
                </Button>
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
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!vehiculoParaEstatus}
        onOpenChange={(abierto) => !abierto && setVehiculoParaEstatus(null)}
        titulo="Cambiar el estatus del vehículo"
        descripcion={
          vehiculoParaEstatus ? (
            <>
              <span className="font-mono font-semibold">{vehiculoParaEstatus.placas}</span> pasará de{" "}
              <span className="font-semibold">{vehiculoParaEstatus.estatus}</span> a{" "}
              <span className="font-semibold">{siguienteEstatus(vehiculoParaEstatus.estatus)}</span>.
            </>
          ) : null
        }
        aviso="Este botón recorre los tres estados en orden: Activo → Inactivo → En Taller → Activo. Para llegar a otro, hay que volver a pulsarlo."
        textoConfirmar="Sí, cambiar"
        cargando={cambiandoEstatus}
        onConfirmar={() => vehiculoParaEstatus && void toggleEstatus(vehiculoParaEstatus)}
      />
    </PageContainer>
  );
}
