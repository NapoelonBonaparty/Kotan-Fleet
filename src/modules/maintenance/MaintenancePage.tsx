import { useEffect, useMemo, useState } from "react";
import { History, Loader2, Pencil, Plus, Search, Trash2, Wrench } from "lucide-react";
import { toast } from "sonner";

import { CargandoKotan } from "@/components/common/CargandoKotan";
import { PageContainer } from "@/components/layout/PageContainer";
import { useFiltroEnUrl } from "@/hooks/useUrlEstado";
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
import { FilaMostrarMas } from "@/components/common/FilaMostrarMas";
import { usePaginacion } from "@/hooks/usePaginacion";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MaintenanceFormDialog } from "@/modules/maintenance/MaintenanceFormDialog";
import { subscribeDispositivosGps } from "@/services/gpsService";
import { subscribeHistorialTraspasos } from "@/services/historialGpsService";
import { eliminarMantenimiento, subscribeMantenimientos } from "@/services/mantenimientoService";
import { listarStaffActivo } from "@/services/usuarioService";
import { subscribeVehiculos } from "@/services/vehiculoService";
import {
  ESTATUS_MANTENIMIENTO_LABELS,
  TIPO_EVENTO_GPS_LABELS,
  TIPO_SERVICIO_MANTENIMIENTO_LABELS,
  type DispositivoGps,
  type EstatusMantenimiento,
  type HistorialGpsTraspaso,
  type Mantenimiento,
  type Usuario,
  type Vehiculo,
} from "@/types";
import { formatFecha, incluyeTexto, normalizarTexto } from "@/utils/format";

type FiltroEstatus = "Todos" | EstatusMantenimiento;

const ESTATUS_BADGE: Record<EstatusMantenimiento, "success" | "secondary" | "warning"> = {
  PENDIENTE: "warning",
  EN_PROCESO: "secondary",
  COMPLETADO: "success",
};

export default function MaintenancePage() {
  // La pestaña activa vive en la URL. Antes era `defaultValue` (no controlado): al ir a otro
  // módulo y volver, o al recargar, siempre se regresaba a la primera pestaña.
  const [pestana, setPestana] = useFiltroEnUrl<string>("tab", "mantenimientos");

  const [mantenimientos, setMantenimientos] = useState<Mantenimiento[]>([]);
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);
  const [dispositivos, setDispositivos] = useState<DispositivoGps[]>([]);
  const [historial, setHistorial] = useState<HistorialGpsTraspaso[]>([]);
  const [tecnicos, setTecnicos] = useState<Usuario[]>([]);
  const [cargando, setCargando] = useState(true);
  const [busqueda, setBusqueda] = useState("");
  const [filtroEstatus, setFiltroEstatus] = useState<FiltroEstatus>("Todos");

  const [dialogAbierto, setDialogAbierto] = useState(false);
  const [mantenimientoEditando, setMantenimientoEditando] = useState<Mantenimiento | null>(null);
  const [mantenimientoParaEliminar, setMantenimientoParaEliminar] = useState<Mantenimiento | null>(null);
  const [eliminando, setEliminando] = useState(false);

  useEffect(() => {
    const unsubMant = subscribeMantenimientos(
      (data) => {
        setMantenimientos(data);
        setCargando(false);
      },
      (error) => {
        console.error(error);
        toast.error("No se pudo cargar la lista de mantenimientos.");
        setCargando(false);
      },
    );
    const unsubVeh = subscribeVehiculos(setVehiculos, (error) => console.error(error));
    const unsubGps = subscribeDispositivosGps(setDispositivos, (error) => console.error(error));
    const unsubHist = subscribeHistorialTraspasos(setHistorial, (error) => console.error(error));
    listarStaffActivo()
      .then(setTecnicos)
      .catch((error) => console.error(error));
    return () => {
      unsubMant();
      unsubVeh();
      unsubGps();
      unsubHist();
    };
  }, []);

  const vehiculosPorId = useMemo(() => new Map(vehiculos.map((v) => [v.id, v])), [vehiculos]);
  const tecnicosPorId = useMemo(() => new Map(tecnicos.map((t) => [t.uid, t])), [tecnicos]);
  const vehiculosDisponibles = useMemo(() => vehiculos.filter((v) => v.estatus !== "Inactivo"), [vehiculos]);

  const mantenimientosFiltrados = useMemo(() => {
    const texto = normalizarTexto(busqueda);
    return mantenimientos.filter((m) => {
      if (filtroEstatus !== "Todos" && m.estatus !== filtroEstatus) return false;
      if (!texto) return true;
      const vehiculo = vehiculosPorId.get(m.vehiculoId);
      const tecnico = m.tecnicoId ? tecnicosPorId.get(m.tecnicoId) : null;
      return (
        incluyeTexto((vehiculo?.placas ?? ""), texto) ||
        incluyeTexto(TIPO_SERVICIO_MANTENIMIENTO_LABELS[m.tipoServicio], texto) ||
        incluyeTexto((tecnico?.nombre ?? ""), texto) ||
        incluyeTexto((m.observaciones ?? ""), texto)
      );
    });
  }, [mantenimientos, busqueda, filtroEstatus, vehiculosPorId, tecnicosPorId]);

  /** Se pintan por tandas: la lista completa son decenas de miles de nodos DOM. */
  const pagMantenimientos = usePaginacion(mantenimientosFiltrados);

  function abrirNuevo() {
    setMantenimientoEditando(null);
    setDialogAbierto(true);
  }

  function abrirEditar(mantenimiento: Mantenimiento) {
    setMantenimientoEditando(mantenimiento);
    setDialogAbierto(true);
  }

  async function handleConfirmarEliminar() {
    if (!mantenimientoParaEliminar) return;
    setEliminando(true);
    try {
      await eliminarMantenimiento(mantenimientoParaEliminar.id);
      toast.success("Mantenimiento eliminado de la programación.");
      setMantenimientoParaEliminar(null);
    } catch (error) {
      console.error("Error al eliminar mantenimiento:", error);
      toast.error("No se pudo eliminar el mantenimiento.");
    } finally {
      setEliminando(false);
    }
  }

  return (
    <PageContainer
      title="Mantenimientos"
      description="Órdenes de servicio y traspasos de GPS."
      actions={
        <Button size="sm" onClick={abrirNuevo}>
          <Plus className="h-4 w-4" />
          Nuevo mantenimiento
        </Button>
      }
    >
      <Tabs value={pestana} onValueChange={setPestana}>
        <div className="overflow-x-auto pt-3 pb-1">
          <TabsList className="w-max min-w-full sm:w-fit sm:min-w-0">
          <TabsTrigger value="mantenimientos">
            <Wrench className="h-3.5 w-3.5" />
            Mantenimientos
          </TabsTrigger>
          <TabsTrigger value="historial">
            <History className="h-3.5 w-3.5" />
            Historial de traspasos GPS
          </TabsTrigger>
        </TabsList>
        </div>

        <TabsContent value="mantenimientos">
          <Card>
            <CardContent className="space-y-4 pt-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative sm:max-w-sm sm:flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                    data-busqueda="" title="Atajo: tecla /" placeholder="Buscar por placa, servicio o técnico…"
                    className="pl-9"
                  />
                </div>
                <Select value={filtroEstatus} onValueChange={(v) => setFiltroEstatus(v as FiltroEstatus)}>
                  <SelectTrigger className="sm:w-44">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Todos">Todos</SelectItem>
                    <SelectItem value="PENDIENTE">Pendientes</SelectItem>
                    <SelectItem value="EN_PROCESO">En proceso</SelectItem>
                    <SelectItem value="COMPLETADO">Completados</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="rounded-md border">
                {/* móvil: Vehículo|Estatus|Acciones */}
                <Table className="col-movil-2 col-movil-4 col-tableta-3">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Vehículo</TableHead>
                      <TableHead>Servicio</TableHead>
                      <TableHead>Técnico</TableHead>
                      <TableHead>Programado</TableHead>
                      <TableHead>Estatus</TableHead>
                      <TableHead className="text-right">Acciones</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {cargando && (
                      <TableRow>
                        <TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
                          <CargandoKotan tamano="sm" />
                        </TableCell>
                      </TableRow>
                    )}
                    {!cargando && mantenimientosFiltrados.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
                          {busqueda ? "No hay mantenimientos que coincidan con la búsqueda." : "Aún no hay mantenimientos registrados."}
                        </TableCell>
                      </TableRow>
                    )}
                    {!cargando &&
                      pagMantenimientos.visibles.map((m) => {
                        const vehiculo = vehiculosPorId.get(m.vehiculoId);
                        const tecnico = m.tecnicoId ? tecnicosPorId.get(m.tecnicoId) : null;
                        return (
                          <TableRow key={m.id}>
                            <TableCell className="text-sm">
                              <div className="font-mono font-medium">{vehiculo?.placas ?? "—"}</div>
                              {vehiculo && (
                                <div className="text-xs text-muted-foreground">
                                  {vehiculo.marca} {vehiculo.modelo}
                                </div>
                              )}
                            </TableCell>
                            <TableCell className="text-sm">{TIPO_SERVICIO_MANTENIMIENTO_LABELS[m.tipoServicio]}</TableCell>
                            <TableCell className="text-sm text-muted-foreground">{tecnico?.nombre ?? "Sin asignar"}</TableCell>
                            <TableCell className="text-sm text-muted-foreground">{formatFecha(m.fechaProgramada)}</TableCell>
                            <TableCell>
                              <Badge variant={ESTATUS_BADGE[m.estatus]}>{ESTATUS_MANTENIMIENTO_LABELS[m.estatus]}</Badge>
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex items-center justify-end gap-1">
                                <Button variant="ghost" size="icon" onClick={() => abrirEditar(m)} title="Editar mantenimiento" className="h-8 w-8">
                                  <Pencil className="h-4 w-4" />
                                  <span className="sr-only">Editar</span>
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => setMantenimientoParaEliminar(m)}
                                  title="Eliminar mantenimiento"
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
                    <FilaMostrarMas columnas={6} paginacion={pagMantenimientos} que="mantenimientos" />
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="historial">
          <Card>
            <CardContent className="space-y-4 pt-6">
              <p className="text-xs text-muted-foreground">
                Bitácora de instalaciones, desmontes y traspasos de GPS entre vehículos — se registra automáticamente, incluyendo lo que
                pase desde este módulo o desde Vehículos. Muestra los últimos {historial.length} eventos.
              </p>
              <div className="rounded-md border">
                {/* móvil: Evento|IMEI|Vehículo nuevo */}
                <Table className="col-movil-1 col-tableta-4 col-tableta-6">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Fecha</TableHead>
                      <TableHead>Evento</TableHead>
                      <TableHead>IMEI</TableHead>
                      <TableHead>Vehículo anterior</TableHead>
                      <TableHead>Vehículo nuevo</TableHead>
                      <TableHead>Técnico</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {historial.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
                          Aún no hay eventos registrados.
                        </TableCell>
                      </TableRow>
                    )}
                    {historial.map((h) => (
                      <TableRow key={h.id}>
                        <TableCell className="text-sm text-muted-foreground">{formatFecha(h.fechaEvento)}</TableCell>
                        <TableCell className="text-sm">{TIPO_EVENTO_GPS_LABELS[h.tipoEvento]}</TableCell>
                        <TableCell className="font-mono text-sm">{h.imei}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {h.vehiculoAnteriorId ? (vehiculosPorId.get(h.vehiculoAnteriorId)?.placas ?? "—") : "—"}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {h.vehiculoNuevoId ? (vehiculosPorId.get(h.vehiculoNuevoId)?.placas ?? "—") : "—"}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {h.tecnicoId ? (tecnicosPorId.get(h.tecnicoId)?.nombre ?? "—") : "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <MaintenanceFormDialog
        open={dialogAbierto}
        onOpenChange={setDialogAbierto}
        mantenimiento={mantenimientoEditando}
        vehiculos={vehiculosDisponibles}
        dispositivosGps={dispositivos}
      />

      {/* Diálogo de confirmación para eliminar mantenimiento */}
      <Dialog
        open={!!mantenimientoParaEliminar}
        onOpenChange={(open) => {
          if (!open && !eliminando) setMantenimientoParaEliminar(null);
        }}
      >
        <DialogContent className="max-w-md">
          {mantenimientoParaEliminar && (() => {
            const vehiculo = vehiculosPorId.get(mantenimientoParaEliminar.vehiculoId);
            return (
              <>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2 text-destructive">
                    <Trash2 className="h-5 w-5" />
                    <span>Eliminar Registro de Mantenimiento</span>
                  </DialogTitle>
                  <DialogDescription className="text-left pt-2 space-y-3">
                    <span className="block text-sm text-foreground">
                      ¿Estás seguro de que deseas eliminar este servicio de{" "}
                      <span className="font-semibold text-foreground">
                        {TIPO_SERVICIO_MANTENIMIENTO_LABELS[mantenimientoParaEliminar.tipoServicio]}
                      </span>{" "}
                      para el vehículo{" "}
                      <span className="font-mono font-semibold text-foreground">
                        {vehiculo?.placas ?? "—"}
                      </span>?
                    </span>
                    <span className="block rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-xs text-muted-foreground">
                      Esta acción eliminará permanentemente la orden de servicio de la programación.
                    </span>
                  </DialogDescription>
                </DialogHeader>

                <DialogFooter className="gap-2 sm:gap-0 pt-2">
                  <Button
                    variant="outline"
                    onClick={() => setMantenimientoParaEliminar(null)}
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
                    <span>Eliminar orden</span>
                  </Button>
                </DialogFooter>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
