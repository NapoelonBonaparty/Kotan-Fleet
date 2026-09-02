import { useEffect, useState } from "react";
import {
  Calendar,
  Car,
  Check,
  Copy,
  FolderOpen,
  Gauge,
  ImagePlus,
  Loader2,
  MessageCircle,
  Navigation,
  Palette,
  Pencil,
  Radio,
  Satellite,
  Trash2,
  UserRound,
  Wallet,
  Wrench,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { MensajeWhatsAppDialog } from "@/components/common/MensajeWhatsAppDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { COLLECTIONS } from "@/lib/collections";
import { EvidenciasSection } from "@/modules/clients/EvidenciasSection";
import { GRUPOS_EVIDENCIAS_VEHICULO } from "@/modules/vehicles/evidenciasVehiculo";
import { subscribeMantenimientosDeVehiculo } from "@/services/mantenimientoService";
import { subscribePagosDeVehiculo } from "@/services/pagoService";
import { etiquetaPeriodo } from "@/utils/facturacion";
import { formatearTelefono, formatFecha, formatMoneda } from "@/utils/format";
import {
  ESTATUS_MANTENIMIENTO_LABELS,
  TIPO_SERVICIO_MANTENIMIENTO_LABELS,
  TIPO_VEHICULO_LABELS,
} from "@/types";
import type { Cliente, DispositivoGps, EstatusVehiculo, Mantenimiento, Pago, Vehiculo } from "@/types";

const ESTATUS_BADGE: Record<EstatusVehiculo, "success" | "secondary" | "warning"> = {
  Activo: "success",
  Inactivo: "secondary",
  "En Taller": "warning",
};

interface VehicleDetailDialogProps {
  vehiculo: Vehiculo | null;
  cliente: Cliente | null;
  gps: DispositivoGps | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEditar: (vehiculo: Vehiculo) => void;
  onAsignarGps: (vehiculo: Vehiculo) => void;
  onVerCliente?: (cliente: Cliente) => void;
  onEliminar?: (vehiculo: Vehiculo) => void;
}

export function VehicleDetailDialog({
  vehiculo,
  cliente,
  gps,
  open,
  onOpenChange,
  onEditar,
  onAsignarGps,
  onVerCliente,
  onEliminar,
}: VehicleDetailDialogProps) {
  const navigate = useNavigate();
  const [copiadoCampo, setCopiadoCampo] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>("mantenimientos");

  const [mantenimientos, setMantenimientos] = useState<Mantenimiento[]>([]);
  const [pagos, setPagos] = useState<Pago[]>([]);
  /** Sin esto, el expediente afirmaba «no hay órdenes de servicio» durante el hueco de carga —
   *  información falsa presentada como hecho, y es la que la gente alcanza a leer. */
  const [cargandoRelacionados, setCargandoRelacionados] = useState(true);

  useEffect(() => {
    if (!open || !vehiculo) return;
    setCargandoRelacionados(true);
    const listas = new Set<string>();
    function marcar(fuente: string) {
      listas.add(fuente);
      if (listas.size >= 2) setCargandoRelacionados(false);
    }

    // Paso 53: consultas POR VEHÍCULO — antes se bajaban las colecciones completas (miles de
    // documentos) para quedarse con los de esta unidad. Ahora Firestore manda solo los suyos.
    const unsubMant = subscribeMantenimientosDeVehiculo(vehiculo.id, (data) => {
      setMantenimientos(data);
      marcar("mantenimientos");
    }, console.error);
    const unsubPagos = subscribePagosDeVehiculo(vehiculo.id, (data) => {
      setPagos(data);
      marcar("pagos");
    }, console.error);

    return () => {
      unsubMant();
      unsubPagos();
    };
  }, [open, vehiculo]);

  /** La pestaña se quedaba pegada entre expedientes (mismo caso que en el del cliente): el diálogo
   *  no se desmonta al cerrar, solo deja de pintar. */
  useEffect(() => {
    if (open) setActiveTab("mantenimientos");
  }, [open, vehiculo?.id]);

  // Desde el paso 53 las suscripciones ya llegan filtradas por vehículo; estos alias existen para
  // no renombrar todo el JSX de abajo.
  const mantenimientosVehiculo = mantenimientos;
  const pagosVehiculo = pagos;

  function copiarTexto(texto: string, campo: string) {
    navigator.clipboard.writeText(texto);
    setCopiadoCampo(campo);
    toast.success(`${campo} copiado al portapapeles.`);
    setTimeout(() => setCopiadoCampo(null), 2000);
  }

  /**
   * Diálogo de WhatsApp con plantillas (paso 43).
   *
   * ⚠ VA ANTES DEL `return null` Y NO DESPUÉS (corregido en el paso 52). Este componente está
   * SIEMPRE montado desde VehiclesPage con `vehiculo={vehiculoViendoDetalle}`, que vale null
   * mientras el expediente está cerrado. Con el `useState` debajo del early-return, el primer
   * render (cerrado) registraba N hooks y el segundo (abierto) N+1 → React truena con «Rendered
   * more hooks than during the previous render» justo al abrir el expediente. Los hooks van todos
   * arriba, sin excepción.
   */
  const [mensajeAbierto, setMensajeAbierto] = useState(false);

  if (!vehiculo) return null;

  const cleanTel = cliente?.telefono?.replace(/\D/g, "") ?? "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-pantalla overflow-hidden flex flex-col p-0 gap-0 border shadow-2xl">
        {/* Cabecera Principal del Modal */}
        <DialogHeader className="p-4 pr-14 sm:p-5 sm:pr-16 border-b bg-card/80 backdrop-blur-md flex flex-row items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/20 shadow-sm">
              <Car className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-base sm:text-lg font-bold tracking-tight text-foreground flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>Expediente de Unidad Vehicular</span>
                <span className="font-mono text-sm px-2.5 py-0.5 rounded-md font-black bg-primary text-primary-foreground tracking-wider shadow-sm">
                  {vehiculo.placas}
                </span>
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                KOTAN Fleet · Ficha Técnica, Telemática & Mantenimientos
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Cuerpo con Scroll y Layout de 2 Columnas */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-muted/10 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-[280px_1fr] gap-5 items-start">
            {/* ======================================================== */}
            {/* COLUMNA IZQUIERDA: PERFIL DE UNIDAD Y TELEMÁTICA */}
            {/* ======================================================== */}
            <div className="space-y-4">
              {/* Tarjeta de Identificación y Badges */}
              <Card className="border bg-card shadow-sm text-center p-5 space-y-3.5 relative overflow-hidden">
                <div className="mx-auto h-24 w-full max-w-[200px] rounded-xl border-2 border-dashed border-primary/30 bg-muted/40 flex flex-col items-center justify-center p-2 shadow-inner">
                  <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">
                    MÉXICO · CHIAPAS
                  </span>
                  <p className="font-mono text-2xl font-black tracking-widest text-foreground">
                    {vehiculo.placas}
                  </p>
                  <span className="text-[9px] text-muted-foreground font-semibold">
                    {vehiculo.marca} {vehiculo.modelo}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <div className="flex flex-wrap justify-center gap-1.5">
                    <Badge variant="secondary" className="px-2.5 py-0.5 text-xs font-semibold">
                      {TIPO_VEHICULO_LABELS[vehiculo.tipoVehiculo]}
                    </Badge>
                    <Badge
                      variant={ESTATUS_BADGE[vehiculo.estatus]}
                      className="px-2.5 py-0.5 text-xs gap-1"
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          vehiculo.estatus === "Activo"
                            ? "bg-success"
                            : vehiculo.estatus === "En Taller"
                            ? "bg-amber-500"
                            : "bg-muted-foreground"
                        }`}
                      />
                      <span>{vehiculo.estatus}</span>
                    </Badge>
                  </div>
                </div>

                {vehiculo.numeroSerieVin && (
                  <div className="pt-2 border-t text-center">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      SERIE / VIN
                    </p>
                    <div className="flex items-center justify-center gap-1 mt-0.5">
                      <span className="font-mono text-xs text-muted-foreground font-medium truncate max-w-[180px]">
                        {vehiculo.numeroSerieVin}
                      </span>
                      <button
                        type="button"
                        onClick={() => copiarTexto(vehiculo.numeroSerieVin!, "VIN")}
                        className="area-tactil text-muted-foreground hover:text-foreground p-0.5"
                        title="Copiar VIN"
                        aria-label="Copiar el número de serie (VIN)"
                      >
                        {copiadoCampo === "VIN" ? (
                          <Check className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </Card>

              {/* Tarjetas Operativas */}
              <div className="space-y-2.5">
                {/* 1. Propietario / Cliente Asignado */}
                <div className="rounded-xl border bg-card p-3.5 shadow-sm space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    <span className="flex items-center gap-1.5">
                      <UserRound className="h-3.5 w-3.5 text-primary" />
                      Propietario / Cliente
                    </span>
                  </div>
                  {cliente ? (
                    <div className="space-y-1.5 pt-0.5">
                      <p className="font-semibold text-sm text-foreground leading-tight">
                        {cliente.nombreCompleto}
                      </p>
                      {cliente.empresaRazonSocial && (
                        <p className="text-xs text-primary font-medium">{cliente.empresaRazonSocial}</p>
                      )}
                      <div className="flex items-center justify-between pt-1 border-t text-xs">
                        <span className="font-mono text-muted-foreground">{formatearTelefono(cliente.telefono)}</span>
                        {cleanTel && (
                          <button
                            type="button"
                            onClick={() => setMensajeAbierto(true)}
                            className="area-tactil text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 p-0.5 flex items-center gap-1 text-[11px] font-medium"
                          >
                            <MessageCircle className="h-3 w-3" />
                            <span>WhatsApp</span>
                          </button>
                        )}
                      </div>
                      {onVerCliente && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="w-full h-7 text-xs font-medium text-primary hover:bg-primary/10 gap-1 mt-1"
                          onClick={() => {
                            onOpenChange(false);
                            onVerCliente(cliente);
                          }}
                        >
                          <FolderOpen className="h-3 w-3" />
                          <span>Ver expediente del cliente</span>
                        </Button>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground italic">Sin cliente asignado</p>
                  )}
                </div>

                {/* 2. Telemática / Rastreador GPS */}
                <div className="rounded-xl border bg-card p-3.5 shadow-sm space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    <span className="flex items-center gap-1.5">
                      <Radio className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      Rastreador GPS
                    </span>
                    {gps ? (
                      <Badge variant="outline" className="text-[10px] text-emerald-600 border-emerald-500/30">
                        Instalado
                      </Badge>
                    ) : (
                      <Badge variant="secondary" className="text-[10px] text-amber-600 border-amber-500/30">
                        Sin GPS
                      </Badge>
                    )}
                  </div>
                  {gps ? (
                    <div className="space-y-1 pt-0.5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-sm font-bold text-foreground">{gps.imei}</span>
                        <button
                          type="button"
                          onClick={() => copiarTexto(gps.imei, "IMEI")}
                          className="area-tactil text-muted-foreground hover:text-foreground"
                          title="Copiar IMEI"
                          aria-label="Copiar el IMEI del GPS"
                        >
                          {copiadoCampo === "IMEI" ? (
                            <Check className="h-3 w-3 text-emerald-600" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {gps.marcaModelo}
                        {gps.simCarrier && ` · SIM ${gps.simCarrier}`}
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground italic">No tiene GPS asignado.</p>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full text-xs h-7 gap-1 font-medium mt-1"
                    onClick={() => {
                      onOpenChange(false);
                      onAsignarGps(vehiculo);
                    }}
                  >
                    <Satellite className="h-3 w-3 text-primary" />
                    <span>{gps ? "Reasignar / Cambiar GPS" : "Asignar Rastreador GPS"}</span>
                  </Button>
                </div>

                {/* 3. Cuota y Facturación */}
                <div className="rounded-xl border bg-card p-3.5 shadow-sm space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    <span className="flex items-center gap-1.5">
                      <Wallet className="h-3.5 w-3.5 text-primary" />
                      Cuota Mensual
                    </span>
                  </div>
                  <div className="pt-0.5">
                    <p className="text-lg font-bold text-foreground font-mono">
                      {vehiculo.cuotaMensual ? formatMoneda(vehiculo.cuotaMensual) : "—"}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {vehiculo.fechaInicioCobro
                        ? `Cobro desde: ${formatFecha(vehiculo.fechaInicioCobro)}`
                        : "Sin fecha de corte específica"}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* ======================================================== */}
            {/* COLUMNA DERECHA: FICHA TÉCNICA Y PESTAÑAS */}
            {/* ======================================================== */}
            <div className="space-y-4">
              {/* Card Superior: Ficha Técnica */}
              <Card className="border bg-card shadow-sm">
                <div className="p-4 sm:p-5 border-b flex flex-wrap items-center justify-between gap-3 bg-muted/20">
                  <div className="flex items-center gap-2">
                    <Car className="h-4 w-4 text-primary" />
                    <span className="text-xs font-bold uppercase tracking-wider text-foreground">
                      Ficha Técnica de la Unidad
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {/* La posición del vehículo en el mapa es la del domicilio geocodificado de su
                        cliente, así que solo tiene sentido si ese cliente está ubicado. */}
                    {cliente?.lat != null && cliente?.lng != null && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs gap-1.5 font-medium border-primary/30 hover:bg-primary/5"
                        onClick={() => {
                          onOpenChange(false);
                          navigate(`/mapa?cliente=${encodeURIComponent(cliente.id)}`);
                        }}
                      >
                        <Navigation className="h-3.5 w-3.5 text-primary" />
                        <span>Rastrear en Mapa</span>
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs gap-1.5 font-medium border-primary/30 hover:bg-primary/5"
                      onClick={() => onEditar(vehiculo)}
                    >
                      <Pencil className="h-3.5 w-3.5 text-primary" />
                      <span>Editar Unidad</span>
                    </Button>
                  </div>
                </div>

                <CardContent className="p-5 space-y-5">
                  {/* Título Principal */}
                  <div className="space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                      VEHÍCULO
                    </p>
                    <h2 className="text-xl sm:text-2xl font-black text-foreground tracking-tight">
                      {vehiculo.marca} {vehiculo.modelo} {vehiculo.anio}
                    </h2>
                    {vehiculo.numeroEconomico && (
                      <p className="text-xs font-semibold text-primary">
                        Número Económico: #{vehiculo.numeroEconomico}
                      </p>
                    )}
                  </div>

                  {/* Grid de Campos Técnicos */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-3.5 pt-2 border-t">
                    {/* Marca y Modelo */}
                    <div className="space-y-0.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                        <Car className="h-3 w-3" />
                        Marca y Modelo
                      </p>
                      <p className="text-sm font-semibold text-foreground">
                        {vehiculo.marca} {vehiculo.modelo}
                      </p>
                    </div>

                    {/* Año */}
                    <div className="space-y-0.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        Año Modelo
                      </p>
                      <p className="text-sm font-mono font-semibold text-foreground">
                        {vehiculo.anio}
                      </p>
                    </div>

                    {/* Color */}
                    <div className="space-y-0.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                        <Palette className="h-3 w-3" />
                        Color de Carrocería
                      </p>
                      <p className="text-sm font-medium text-foreground">
                        {vehiculo.color || "—"}
                      </p>
                    </div>

                    {/* Tipo de Vehículo */}
                    <div className="space-y-0.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                        <Car className="h-3 w-3" />
                        Tipo de Carrocería
                      </p>
                      <p className="text-sm font-medium text-foreground">
                        {TIPO_VEHICULO_LABELS[vehiculo.tipoVehiculo]}
                      </p>
                    </div>

                    {/* Kilometraje */}
                    <div className="space-y-0.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                        <Gauge className="h-3 w-3" />
                        Kilometraje Odómetro
                      </p>
                      <p className="text-sm font-mono font-semibold text-foreground">
                        {vehiculo.kilometrajeActual != null
                          ? `${vehiculo.kilometrajeActual.toLocaleString("es-MX")} km`
                          : "—"}
                      </p>
                    </div>

                    {/* Registro en Sistema */}
                    <div className="space-y-0.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        Fecha de Alta
                      </p>
                      <p className="text-sm font-medium text-foreground">
                        {formatFecha(vehiculo.fechaCreacion)}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Pestañas Inferiores: Mantenimientos, Pagos, Evidencias */}
              <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-3">
                <div className="overflow-x-auto pt-3 pb-1">
                <TabsList className="w-max min-w-full sm:grid sm:w-full sm:grid-cols-3">
                  <TabsTrigger value="mantenimientos" className="text-xs gap-1.5">
                    <Wrench className="h-3.5 w-3.5" />
                    <span>Mantenimientos ({mantenimientosVehiculo.length})</span>
                  </TabsTrigger>
                  <TabsTrigger value="evidencias" className="text-xs gap-1.5">
                    <ImagePlus className="h-3.5 w-3.5" />
                    <span>Fotos y Documentos</span>
                  </TabsTrigger>
                  <TabsTrigger value="pagos" className="text-xs gap-1.5">
                    <Wallet className="h-3.5 w-3.5" />
                    <span>Pagos ({pagosVehiculo.length})</span>
                  </TabsTrigger>
                </TabsList>
                </div>

                {/* TAB 1: MANTENIMIENTOS */}
                <TabsContent value="mantenimientos">
                  <Card className="border bg-card shadow-sm">
                    <div className="p-0 overflow-hidden">
                      {/* móvil: Fecha|Servicio|Estatus */}
                      <Table className="col-movil-3">
                        <TableHeader>
                          <TableRow className="bg-muted/40">
                            <TableHead>Fecha</TableHead>
                            <TableHead>Servicio</TableHead>
                            <TableHead>Observaciones</TableHead>
                            <TableHead className="text-right">Estatus</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {mantenimientosVehiculo.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={4} className="py-8 text-center text-xs text-muted-foreground">
                                {cargandoRelacionados ? (
                                  <span className="inline-flex items-center gap-2">
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    Cargando órdenes de servicio…
                                  </span>
                                ) : (
                                  "No hay órdenes de servicio o mantenimientos registrados para este vehículo."
                                )}
                              </TableCell>
                            </TableRow>
                          ) : (
                            mantenimientosVehiculo.map((m) => (
                              <TableRow key={m.id} className="hover:bg-muted/30">
                                <TableCell className="text-xs text-muted-foreground font-mono">
                                  {formatFecha(m.fechaProgramada || m.fechaRealizada)}
                                </TableCell>
                                <TableCell className="text-xs font-semibold">
                                  {TIPO_SERVICIO_MANTENIMIENTO_LABELS[m.tipoServicio]}
                                </TableCell>
                                <TableCell className="text-xs text-muted-foreground max-w-[200px] truncate">
                                  {m.observaciones || "—"}
                                </TableCell>
                                <TableCell className="text-right">
                                  <Badge
                                    variant={
                                      m.estatus === "COMPLETADO"
                                        ? "success"
                                        : m.estatus === "EN_PROCESO"
                                        ? "warning"
                                        : "secondary"
                                    }
                                    className="text-[10px]"
                                  >
                                    {ESTATUS_MANTENIMIENTO_LABELS[m.estatus]}
                                  </Badge>
                                </TableCell>
                              </TableRow>
                            ))
                          )}
                        </TableBody>
                      </Table>
                    </div>
                  </Card>
                </TabsContent>

                {/* TAB 2: EVIDENCIAS */}
                <TabsContent value="evidencias">
                  <EvidenciasSection
                    parentCollection={COLLECTIONS.VEHICULOS}
                    parentId={vehiculo.id}
                    grupos={GRUPOS_EVIDENCIAS_VEHICULO}
                  />
                </TabsContent>

                {/* TAB 3: PAGOS */}
                <TabsContent value="pagos">
                  <Card className="border bg-card shadow-sm">
                    <div className="p-0 overflow-hidden">
                      {/* móvil: Fecha|Monto */}
                      <Table className="col-movil-2 col-movil-3 col-tableta-4">
                        <TableHeader>
                          <TableRow className="bg-muted/40">
                            <TableHead>Fecha</TableHead>
                            <TableHead>Concepto</TableHead>
                            <TableHead>Período(s)</TableHead>
                            <TableHead>Método</TableHead>
                            <TableHead className="text-right">Monto</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {pagosVehiculo.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={5} className="py-8 text-center text-xs text-muted-foreground">
                                {cargandoRelacionados ? (
                                  <span className="inline-flex items-center gap-2">
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    Cargando pagos…
                                  </span>
                                ) : (
                                  "No hay pagos asociados directamente a esta unidad."
                                )}
                              </TableCell>
                            </TableRow>
                          ) : (
                            pagosVehiculo.map((p) => (
                              <TableRow key={p.id} className="hover:bg-muted/30">
                                <TableCell className="text-xs text-muted-foreground">
                                  {formatFecha(p.fechaPago)}
                                </TableCell>
                                <TableCell className="text-xs font-semibold">
                                  {p.concepto}
                                </TableCell>
                                <TableCell className="text-xs font-mono text-muted-foreground">
                                  {p.periodos && p.periodos.length > 0 ? p.periodos.map(etiquetaPeriodo).join(", ") : "—"}
                                </TableCell>
                                <TableCell className="text-xs">
                                  <Badge variant="outline" className="text-[10px]">
                                    {p.metodoPago}
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-right text-xs font-bold font-mono text-emerald-700 dark:text-emerald-400">
                                  {formatMoneda(p.monto)}
                                </TableCell>
                              </TableRow>
                            ))
                          )}
                        </TableBody>
                      </Table>
                    </div>
                  </Card>
                </TabsContent>
              </Tabs>
            </div>
          </div>
        </div>

        {/* Pie del Diálogo */}
        <div className="p-3 sm:p-4 border-t bg-card/80 backdrop-blur-md flex flex-wrap items-center justify-between gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cerrar Expediente
          </Button>

          <div className="flex flex-wrap items-center gap-2">
            {onEliminar && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onEliminar(vehiculo)}
                className="gap-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
              >
                <Trash2 className="h-4 w-4" />
                <span>Eliminar</span>
              </Button>
            )}
            <Button type="button" size="sm" onClick={() => onEditar(vehiculo)} className="gap-1.5">
              <Pencil className="h-4 w-4" />
              <span>Editar vehículo</span>
            </Button>
          </div>
        </div>
      </DialogContent>

      {/* WhatsApp con plantillas (paso 43): la unidad es esta, no se pregunta. */}
      {cliente && (
        <MensajeWhatsAppDialog
          open={mensajeAbierto}
          onOpenChange={setMensajeAbierto}
          cliente={cliente}
          vehiculos={[vehiculo]}
          vehiculoFijo={vehiculo}
        />
      )}
    </Dialog>
  );
}
