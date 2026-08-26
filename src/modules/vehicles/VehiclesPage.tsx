import { useEffect, useMemo, useState } from "react";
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

import { PageContainer } from "@/components/layout/PageContainer";
import { Badge } from "@/components/ui/badge";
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
import { ClientDetailDialog } from "@/modules/clients/ClientDetailDialog";
import { GpsAssignDialog } from "@/modules/vehicles/GpsAssignDialog";
import { VehicleDetailDialog } from "@/modules/vehicles/VehicleDetailDialog";
import { VehicleFormDialog } from "@/modules/vehicles/VehicleFormDialog";
import { subscribeClientes } from "@/services/clienteService";
import { subscribeDispositivosGps } from "@/services/gpsService";
import { eliminarVehiculo, setEstatusVehiculo, subscribeVehiculos } from "@/services/vehiculoService";
import { formatMoneda } from "@/utils/format";
import type { Cliente, DispositivoGps, EstatusVehiculo, TipoVehiculo, Vehiculo } from "@/types";

type FiltroEstatus = "Todos" | EstatusVehiculo;
type FiltroTipo = "Todos" | TipoVehiculo;
type FiltroGps = "Todos" | "ConGps" | "SinGps";

const ESTATUS_BADGE: Record<EstatusVehiculo, "success" | "secondary" | "warning"> = {
  Activo: "success",
  Inactivo: "secondary",
  "En Taller": "warning",
};

export default function VehiclesPage() {
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [dispositivos, setDispositivos] = useState<DispositivoGps[]>([]);
  const [cargando, setCargando] = useState(true);

  // Filtros con valor por defecto "Todos"
  const [busqueda, setBusqueda] = useState("");
  const [filtroEstatus, setFiltroEstatus] = useState<FiltroEstatus>("Todos");
  const [filtroTipo, setFiltroTipo] = useState<FiltroTipo>("Todos");
  const [filtroGps, setFiltroGps] = useState<FiltroGps>("Todos");

  // Modales
  const [dialogAbierto, setDialogAbierto] = useState(false);
  const [vehiculoEditando, setVehiculoEditando] = useState<Vehiculo | null>(null);
  const [vehiculoViendoDetalle, setVehiculoViendoDetalle] = useState<Vehiculo | null>(null);
  const [clienteViendoDetalle, setClienteViendoDetalle] = useState<Cliente | null>(null);
  const [gpsDialogAbierto, setGpsDialogAbierto] = useState(false);
  const [vehiculoParaGps, setVehiculoParaGps] = useState<Vehiculo | null>(null);
  const [vehiculoParaEliminar, setVehiculoParaEliminar] = useState<Vehiculo | null>(null);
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

  const vehiculosFiltrados = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();

    return vehiculos.filter((v) => {
      // 1. Filtro Estatus
      if (filtroEstatus !== "Todos" && v.estatus !== filtroEstatus) return false;

      // 2. Filtro Tipo
      if (filtroTipo !== "Todos" && v.tipoVehiculo !== filtroTipo) return false;

      // 3. Filtro GPS
      if (filtroGps === "ConGps" && !v.gpsId) return false;
      if (filtroGps === "SinGps" && v.gpsId) return false;

      // 4. Búsqueda amplia
      if (!texto) return true;
      const cliente = clientesPorId.get(v.clienteId);
      const gps = v.gpsId ? dispositivosPorId.get(v.gpsId) : null;

      return (
        v.placas.toLowerCase().includes(texto) ||
        v.marca.toLowerCase().includes(texto) ||
        v.modelo.toLowerCase().includes(texto) ||
        v.anio.toString().includes(texto) ||
        (v.numeroEconomico ?? "").toLowerCase().includes(texto) ||
        (v.numeroSerieVin ?? "").toLowerCase().includes(texto) ||
        (v.color ?? "").toLowerCase().includes(texto) ||
        (cliente?.nombreCompleto ?? "").toLowerCase().includes(texto) ||
        (cliente?.empresaRazonSocial ?? "").toLowerCase().includes(texto) ||
        (gps?.imei ?? "").includes(texto)
      );
    });
  }, [vehiculos, busqueda, filtroEstatus, filtroTipo, filtroGps, clientesPorId, dispositivosPorId]);

  function abrirNuevo() {
    setVehiculoEditando(null);
    setDialogAbierto(true);
  }

  function abrirEditar(vehiculo: Vehiculo) {
    setVehiculoEditando(vehiculo);
    setDialogAbierto(true);
  }

  function abrirDetalle(vehiculo: Vehiculo) {
    setVehiculoViendoDetalle(vehiculo);
  }

  function abrirGps(vehiculo: Vehiculo) {
    setVehiculoParaGps(vehiculo);
    setGpsDialogAbierto(true);
  }

  async function toggleEstatus(vehiculo: Vehiculo) {
    const nuevo: EstatusVehiculo =
      vehiculo.estatus === "Activo" ? "Inactivo" : vehiculo.estatus === "Inactivo" ? "En Taller" : "Activo";
    try {
      await setEstatusVehiculo(vehiculo.id, nuevo);
      toast.success(`Estatus cambiado a ${nuevo}.`);
    } catch (error) {
      console.error(error);
      toast.error("No se pudo actualizar el estatus del vehículo.");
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
        <Button size="sm" onClick={abrirNuevo} className="gap-1.5 shadow-sm">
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
            <div className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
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
                placeholder="Buscar por placa, marca, modelo, VIN, eco, cliente o IMEI…"
                className="pl-9 pr-8"
              />
              {busqueda && (
                <button
                  type="button"
                  onClick={() => setBusqueda("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-0.5"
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
                  <SelectTrigger className="w-full sm:w-36 text-xs h-9">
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
                  <SelectTrigger className="w-full sm:w-36 text-xs h-9">
                    <SelectValue placeholder="Tipo" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Todos">Todos los tipos</SelectItem>
                    <SelectItem value="Sedán">Sedán</SelectItem>
                    <SelectItem value="SUV">SUV</SelectItem>
                    <SelectItem value="Pickup">Pickup</SelectItem>
                    <SelectItem value="Camión">Camión</SelectItem>
                    <SelectItem value="Motocicleta">Motocicleta</SelectItem>
                    <SelectItem value="Van">Van</SelectItem>
                    <SelectItem value="Tractocamión">Tractocamión</SelectItem>
                    <SelectItem value="Remolque">Remolque</SelectItem>
                    <SelectItem value="Otro">Otro</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Filtro 3: Estado de GPS */}
              <div className="w-full sm:w-auto">
                <Select value={filtroGps} onValueChange={(v) => setFiltroGps(v as FiltroGps)}>
                  <SelectTrigger className="w-full sm:w-40 text-xs h-9">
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

          {/* Tabla de Vehículos Enriquecida */}
          <div className="rounded-md border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40">
                  <TableHead>Placa / Matrícula</TableHead>
                  <TableHead>Vehículo y Tipo</TableHead>
                  <TableHead>Propietario / Cliente</TableHead>
                  <TableHead>Rastreador GPS</TableHead>
                  <TableHead>Cuota Mensual</TableHead>
                  <TableHead>Estatus</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {cargando && (
                  <TableRow>
                    <TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                      <Loader2 className="mx-auto h-5 w-5 animate-spin" />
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
                  vehiculosFiltrados.map((vehiculo) => {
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
                            <span>{vehiculo.tipoVehiculo}</span>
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
                              onClick={() => setClienteViendoDetalle(cliente)}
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
                            onClick={() => toggleEstatus(vehiculo)}
                            className="cursor-pointer"
                            title="Haz clic para alternar estatus"
                          >
                            <Badge variant={ESTATUS_BADGE[vehiculo.estatus]} className="text-[11px] gap-1">
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  vehiculo.estatus === "Activo"
                                    ? "bg-emerald-500"
                                    : vehiculo.estatus === "En Taller"
                                    ? "bg-amber-500"
                                    : "bg-muted-foreground"
                                }`}
                              />
                              <span>{vehiculo.estatus}</span>
                            </Badge>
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
                              <span className="hidden sm:inline">Expediente</span>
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
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <VehicleFormDialog
        open={dialogAbierto}
        onOpenChange={setDialogAbierto}
        vehiculo={vehiculoEditando}
        clientes={clientesActivos}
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
        onOpenChange={(open) => !open && setVehiculoViendoDetalle(null)}
        onEditar={(v) => {
          setVehiculoViendoDetalle(null);
          abrirEditar(v);
        }}
        onAsignarGps={(v) => {
          setVehiculoViendoDetalle(null);
          abrirGps(v);
        }}
        onVerCliente={(c) => {
          setVehiculoViendoDetalle(null);
          setClienteViendoDetalle(c);
        }}
        onEliminar={(v) => {
          setVehiculoViendoDetalle(null);
          setVehiculoParaEliminar(v);
        }}
      />

      <ClientDetailDialog
        cliente={clienteViendoDetalle}
        open={!!clienteViendoDetalle}
        onOpenChange={(open) => !open && setClienteViendoDetalle(null)}
        onEditar={() => {
          setClienteViendoDetalle(null);
        }}
      />

      <GpsAssignDialog
        open={gpsDialogAbierto}
        onOpenChange={setGpsDialogAbierto}
        vehiculo={vehiculoParaGps}
        gpsInstalado={vehiculoParaGps?.gpsId ? (dispositivosPorId.get(vehiculoParaGps.gpsId) ?? null) : null}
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
    </PageContainer>
  );
}
