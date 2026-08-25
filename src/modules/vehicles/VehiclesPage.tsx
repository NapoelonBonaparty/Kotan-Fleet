import { useEffect, useMemo, useState } from "react";
import { Link2, Loader2, Pencil, Plus, Satellite, Search } from "lucide-react";
import { toast } from "sonner";

import { PageContainer } from "@/components/layout/PageContainer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { GpsAssignDialog } from "@/modules/vehicles/GpsAssignDialog";
import { VehicleFormDialog } from "@/modules/vehicles/VehicleFormDialog";
import { subscribeClientes } from "@/services/clienteService";
import { subscribeDispositivosGps } from "@/services/gpsService";
import { subscribeVehiculos } from "@/services/vehiculoService";
import type { Cliente, DispositivoGps, EstatusVehiculo, Vehiculo } from "@/types";

type FiltroEstatus = "Todos" | EstatusVehiculo;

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
  const [busqueda, setBusqueda] = useState("");
  const [filtroEstatus, setFiltroEstatus] = useState<FiltroEstatus>("Activo");

  const [dialogAbierto, setDialogAbierto] = useState(false);
  const [vehiculoEditando, setVehiculoEditando] = useState<Vehiculo | null>(null);
  const [gpsDialogAbierto, setGpsDialogAbierto] = useState(false);
  const [vehiculoParaGps, setVehiculoParaGps] = useState<Vehiculo | null>(null);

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
      },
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

  const vehiculosFiltrados = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    return vehiculos.filter((v) => {
      if (filtroEstatus !== "Todos" && v.estatus !== filtroEstatus) return false;
      if (!texto) return true;
      const cliente = clientesPorId.get(v.clienteId);
      return (
        v.placas.toLowerCase().includes(texto) ||
        v.marca.toLowerCase().includes(texto) ||
        v.modelo.toLowerCase().includes(texto) ||
        (v.numeroEconomico ?? "").toLowerCase().includes(texto) ||
        (cliente?.nombreCompleto ?? "").toLowerCase().includes(texto)
      );
    });
  }, [vehiculos, busqueda, filtroEstatus, clientesPorId]);

  function abrirNuevo() {
    setVehiculoEditando(null);
    setDialogAbierto(true);
  }

  function abrirEditar(vehiculo: Vehiculo) {
    setVehiculoEditando(vehiculo);
    setDialogAbierto(true);
  }

  function abrirGps(vehiculo: Vehiculo) {
    setVehiculoParaGps(vehiculo);
    setGpsDialogAbierto(true);
  }

  return (
    <PageContainer
      title="Vehículos"
      description="Parque vehicular y su GPS asignado."
      actions={
        <Button size="sm" onClick={abrirNuevo}>
          <Plus className="h-4 w-4" />
          Nuevo vehículo
        </Button>
      }
    >
      <Card>
        <CardContent className="space-y-4 pt-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative sm:max-w-sm sm:flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar por placa, marca, modelo o cliente…"
                className="pl-9"
              />
            </div>
            <Select value={filtroEstatus} onValueChange={(v) => setFiltroEstatus(v as FiltroEstatus)}>
              <SelectTrigger className="sm:w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Activo">Activos</SelectItem>
                <SelectItem value="Inactivo">Inactivos</SelectItem>
                <SelectItem value="En Taller">En taller</SelectItem>
                <SelectItem value="Todos">Todos</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Placas</TableHead>
                  <TableHead>Vehículo</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>GPS</TableHead>
                  <TableHead>Estatus</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {cargando && (
                  <TableRow>
                    <TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
                      <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                    </TableCell>
                  </TableRow>
                )}
                {!cargando && vehiculosFiltrados.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
                      {busqueda ? "No hay vehículos que coincidan con la búsqueda." : "Aún no hay vehículos registrados."}
                    </TableCell>
                  </TableRow>
                )}
                {!cargando &&
                  vehiculosFiltrados.map((vehiculo) => {
                    const cliente = clientesPorId.get(vehiculo.clienteId);
                    const gps = vehiculo.gpsId ? dispositivosPorId.get(vehiculo.gpsId) : null;
                    return (
                      <TableRow key={vehiculo.id}>
                        <TableCell className="font-mono font-medium">{vehiculo.placas}</TableCell>
                        <TableCell className="text-sm">
                          <div>
                            {vehiculo.marca} {vehiculo.modelo} · {vehiculo.anio}
                          </div>
                          {vehiculo.numeroEconomico && <div className="text-xs text-muted-foreground">Eco. {vehiculo.numeroEconomico}</div>}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">{cliente?.nombreCompleto ?? "—"}</TableCell>
                        <TableCell>
                          <button
                            onClick={() => abrirGps(vehiculo)}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-dashed px-2 py-1 text-xs hover:bg-accent"
                          >
                            {gps ? (
                              <>
                                <Satellite className="h-3.5 w-3.5 text-primary" />
                                {gps.imei}
                              </>
                            ) : (
                              <>
                                <Link2 className="h-3.5 w-3.5 text-muted-foreground" />
                                Asignar GPS
                              </>
                            )}
                          </button>
                        </TableCell>
                        <TableCell>
                          <Badge variant={ESTATUS_BADGE[vehiculo.estatus]}>{vehiculo.estatus}</Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button variant="ghost" size="icon" onClick={() => abrirEditar(vehiculo)}>
                            <Pencil className="h-4 w-4" />
                            <span className="sr-only">Editar</span>
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <VehicleFormDialog open={dialogAbierto} onOpenChange={setDialogAbierto} vehiculo={vehiculoEditando} clientes={clientesActivos} />

      <GpsAssignDialog
        open={gpsDialogAbierto}
        onOpenChange={setGpsDialogAbierto}
        vehiculo={vehiculoParaGps}
        gpsInstalado={vehiculoParaGps?.gpsId ? (dispositivosPorId.get(vehiculoParaGps.gpsId) ?? null) : null}
      />
    </PageContainer>
  );
}
