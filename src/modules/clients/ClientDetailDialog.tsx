import { useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar,
  Car,
  Check,
  CheckCircle2,
  Copy,
  FolderOpen,
  IdCard,
  ImagePlus,
  Mail,
  MapPin,
  MessageCircle,
  Navigation,
  Pencil,
  UserPlus,
  Phone,
  Radio,
  Trash2,
  UserRound,
  Loader2,
  Wallet,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PanelUnidad, type SeccionUnidad } from "@/modules/clients/PanelUnidad";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { COLLECTIONS } from "@/lib/collections";
import { cn } from "@/lib/utils";
import { EvidenciasSection, type GrupoEvidencia } from "@/modules/clients/EvidenciasSection";
import { avatarInmediato, obtenerFotoPerfilCliente } from "@/services/clienteService";
import { estadoCuentaCliente, estadoCuentaVehiculo, etiquetaPeriodo, periodoDeFecha } from "@/utils/facturacion";
import { subscribeDispositivosGps } from "@/services/gpsService";
import { subscribePagosDeCliente } from "@/services/pagoService";
import { subscribeVehiculos } from "@/services/vehiculoService";
import { MensajeWhatsAppDialog } from "@/components/common/MensajeWhatsAppDialog";
import { formatearTelefono, formatFecha, formatMoneda } from "@/utils/format";
import type { Cliente, DispositivoGps, Pago, TipoCliente, Vehiculo } from "@/types";

const GRUPOS_EVIDENCIAS_CLIENTE: GrupoEvidencia[] = [
  { tipo: "INE", etiqueta: "Credencial INE / Identificación", icono: IdCard },
  { tipo: "Vehiculo", etiqueta: "Vehículos / Documentación adicional", icono: ImagePlus },
];

const TIPO_LABEL: Record<TipoCliente, string> = {
  Particular: "Particular",
  Flotillero: "Flotillero",
  Empresarial: "Empresarial",
};

interface ClientDetailDialogProps {
  cliente: Cliente | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEditar: (cliente: Cliente) => void;
  onEliminar?: (cliente: Cliente) => void;
  /** Abrir el registro de un pago para este cliente, desde donde se ve el adeudo. */
  onRegistrarPago?: (cliente: Cliente) => void;
  /**
   * Abrir el expediente COMPLETO de una unidad, en el módulo de Vehículos. Desde el paso 55 ya no
   * es lo que pasa al tocar la fila —eso abre el panel lateral, sin salirse del expediente— sino
   * el botón «Expediente completo» del panel, para cuando de verdad se quiere ir allá.
   */
  onVerVehiculo?: (vehiculo: Vehiculo) => void;
  /** Editar una unidad desde el panel lateral, sin cerrar el expediente del cliente (paso 55). */
  onEditarVehiculo?: (vehiculo: Vehiculo) => void;
  /** Se apila POR ENCIMA del formulario de alta (ver un parecido sin perder lo capturado).
   *  Va por z-index explícito y no por el orden del DOM, que es demasiado frágil. */
  porEncima?: boolean;
  /** Acaba de crearse: muestra la barra temporal con «Registrar otro» y «Editar». */
  recienCreado?: boolean;
  onRegistrarOtro?: () => void;
}

function calcularEdad(fechaNacimiento?: { toDate?: () => Date } | null): string | null {
  if (!fechaNacimiento?.toDate) return null;
  const hoy = new Date();
  const nac = fechaNacimiento.toDate();
  let edad = hoy.getFullYear() - nac.getFullYear();
  const m = hoy.getMonth() - nac.getMonth();
  if (m < 0 || (m === 0 && hoy.getDate() < nac.getDate())) {
    edad--;
  }
  return edad > 0 ? `${edad} años` : null;
}

export function ClientDetailDialog({ cliente, open, onOpenChange, onEditar, onEliminar, onRegistrarPago, onVerVehiculo,
  onEditarVehiculo,
  porEncima,
  recienCreado,
  onRegistrarOtro,
}: ClientDetailDialogProps) {
  const navigate = useNavigate();
  const [copiadoCampo, setCopiadoCampo] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>("vehiculos");

  /** Foto de perfil en tamaño completo. La lista solo trae la miniatura de 96 px (ver
   *  types/cliente.ts); aquí el avatar se pinta a 112 px, así que se pide el original al abrir el
   *  expediente — una lectura, y solo cuando alguien de verdad lo abre. Mientras llega se muestra
   *  la miniatura, de modo que nunca hay un hueco. */
  const [fotoCompleta, setFotoCompleta] = useState<string | null>(null);
  /** Con años de historia los pagos crecen sin tope (paso 45): se pintan los 50 recientes y un
   *  botón trae el resto. Los vehículos no llevan tope: ni un flotillero grande pasa de decenas. */
  const [verTodosLosPagos, setVerTodosLosPagos] = useState(false);
  /** El panel lateral es un resumen: 15 placas bastan para reconocer al cliente. */
  const [mostrarTodasLasPlacas, setMostrarTodasLasPlacas] = useState(false);
  /**
   * La unidad abierta en el panel lateral (paso 55), y por qué puerta se entró. `origenPanel`
   * guarda el botón que lo abrió para devolverle el foco al cerrar — sin eso el teclado se queda
   * sin punto de retorno.
   */
  const [unidadPanel, setUnidadPanel] = useState<{ vehiculoId: string; seccion: SeccionUnidad } | null>(null);
  const origenPanel = useRef<HTMLElement | null>(null);

  function abrirPanel(vehiculoId: string, seccion: SeccionUnidad, origen: HTMLElement | null) {
    origenPanel.current = origen;
    setUnidadPanel({ vehiculoId, seccion });
  }
  /** Diálogo de WhatsApp con plantillas (paso 43). */
  const [mensajeAbierto, setMensajeAbierto] = useState(false);

  // Datos relacionados en tiempo real
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);
  const [pagos, setPagos] = useState<Pago[]>([]);
  const [dispositivos, setDispositivos] = useState<DispositivoGps[]>([]);
  /** Mientras las suscripciones no han traído nada, el expediente NO puede afirmar "no tiene
   *  vehículos": eso es información falsa presentada como hecho, y es la que la gente lee. */
  const [cargandoRelacionados, setCargandoRelacionados] = useState(true);
  /** "YYYY-MM" de hoy. Se captura en el callback del listener y no en el render, por la regla de
   *  pureza (misma nota que en Dashboard y en utils/facturacion.ts). */
  const [periodoHoy, setPeriodoHoy] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !cliente) return;
    setCargandoRelacionados(true);
    const listas = new Set<string>();
    function marcar(fuente: string) {
      listas.add(fuente);
      if (listas.size >= 3) setCargandoRelacionados(false);
    }

    const unsubVehiculos = subscribeVehiculos((data) => {
      setVehiculos(data);
      marcar("vehiculos");
    }, console.error);
    // Paso 53: consulta POR CLIENTE — antes se bajaba la colección completa para filtrar en memoria.
    const unsubPagos = subscribePagosDeCliente(cliente.id, (data) => {
      setPagos(data);
      setPeriodoHoy(periodoDeFecha(new Date()));
      marcar("pagos");
    }, console.error);
    const unsubGps = subscribeDispositivosGps((data) => {
      setDispositivos(data);
      marcar("gps");
    }, console.error);

    return () => {
      unsubVehiculos();
      unsubPagos();
      unsubGps();
    };
  }, [open, cliente]);

  /** La pestaña se quedaba pegada entre expedientes: abrir el cliente A, ir a «Pagos», cerrar, abrir
   *  el cliente B — y B se abría en «Pagos». El diálogo no se desmonta al cerrar, solo deja de
   *  pintar, así que `activeTab` sobrevivía. */
  useEffect(() => {
    if (open) {
      setActiveTab("vehiculos");
      setVerTodosLosPagos(false);
      setMostrarTodasLasPlacas(false);
      setUnidadPanel(null);
    }
  }, [open, cliente?.id]);

  useEffect(() => {
    if (!open || !cliente) {
      setFotoCompleta(null);
      return;
    }
    let vigente = true;
    void obtenerFotoPerfilCliente(cliente).then((url) => {
      // El guardia evita pintar la foto de un cliente que ya se cerró o se cambió por otro.
      if (vigente) setFotoCompleta(url);
    });
    return () => {
      vigente = false;
    };
  }, [open, cliente]);

  const avatarUrl = (cliente ? fotoCompleta ?? avatarInmediato(cliente) : undefined) ?? undefined;

  const vehiculosCliente = useMemo(
    () => (cliente ? vehiculos.filter((v) => v.clienteId === cliente.id) : []),
    [vehiculos, cliente]
  );

  // Desde el paso 53 la suscripción ya llega filtrada por cliente.
  const pagosCliente = pagos;
  const pagosVisibles = verTodosLosPagos ? pagosCliente : pagosCliente.slice(0, 50);

  const gpsPorId = useMemo(() => new Map(dispositivos.map((d) => [d.id, d])), [dispositivos]);

  // Cuota mensual acumulada
  const cuotaMensualTotal = useMemo(
    () => vehiculosCliente.reduce((acc, v) => acc + (v.cuotaMensual ?? 0), 0),
    [vehiculosCliente]
  );

  /** Cuántas unidades están de verdad activas. El rótulo de abajo decía "Vehículos Activos" pero
   *  mostraba el total sin filtrar: un cliente con dos unidades dadas de baja leía "2". */
  const vehiculosActivos = useMemo(
    () => vehiculosCliente.filter((v) => v.estatus === "Activo").length,
    [vehiculosCliente]
  );

  /**
   * ESTADO DE CUENTA — la pregunta más frecuente de una oficina de cobranza: «¿este cliente debe?».
   * El expediente nunca importaba facturacion.ts, aunque ya estaba suscrito a vehículos y a pagos,
   * que es exactamente lo que piden estadoCuentaVehiculo y estadoCuentaCliente. Había que cerrar el
   * expediente, ir a Finanzas y buscar otra vez por nombre para responderla.
   */
  const estadoCuenta = useMemo(() => {
    if (!cliente || !periodoHoy) return null;
    // Paso 53: el adeudo sale de `vehiculo.periodosPagados` — la MISMA fuente que Finanzas y el
    // Dashboard, así que las tres pantallas no pueden decir cifras distintas.
    const porVehiculo = vehiculosCliente.map((v) => ({
      vehiculo: v,
      estado: estadoCuentaVehiculo(v, periodoHoy),
    }));
    return {
      resumen: estadoCuentaCliente(cliente.id, porVehiculo.map((x) => x.estado)),
      porVehiculo: porVehiculo.filter((x) => x.estado.facturable),
    };
  }, [cliente, vehiculosCliente, periodoHoy]);

  /** Cuántas unidades aportan de verdad al importe mensual. El rótulo decía "Total acumulado de N
   *  unidades" usando el total de vehículos, cuando la suma solo incluye las que tienen cuota. */
  const unidadesConCuota = useMemo(
    () => vehiculosCliente.filter((v) => (v.cuotaMensual ?? 0) > 0).length,
    [vehiculosCliente]
  );

  function copiarTexto(texto: string, campo: string) {
    navigator.clipboard.writeText(texto);
    setCopiadoCampo(campo);
    toast.success(`${campo} copiado al portapapeles.`);
    setTimeout(() => setCopiadoCampo(null), 2000);
  }

  if (!cliente) return null;

  const edadStr = calcularEdad(cliente.fechaNacimiento);
  const cleanTel = cliente.telefono.replace(/\D/g, "");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "max-h-pantalla overflow-hidden flex flex-col p-0 gap-0 border shadow-2xl transition-[max-width] duration-normal ease-out",
          // Con el panel abierto la ventana crece en vez de encoger la tabla (paso 55).
          unidadPanel ? "max-w-7xl" : "max-w-5xl",
          porEncima && "z-popover",
        )}
        classNameFondo={porEncima ? "z-modal" : undefined}
      >
        {/* Cabecera Principal del Modal */}
        <DialogHeader className="p-4 pr-14 sm:p-5 sm:pr-16 border-b bg-card/80 backdrop-blur-md flex flex-row items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/20 shadow-sm">
              <FolderOpen className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-base sm:text-lg font-bold tracking-tight text-foreground flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>Expediente Oficial de Cliente</span>
                <span className="text-xs px-2 py-0.5 rounded-full font-mono bg-muted font-normal text-muted-foreground">
                  ID: {cliente.id.slice(0, 8)}…
                </span>
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                KOTAN Fleet · Seguridad Digital & Monitoreo Vehicular
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Barra temporal del alta recién hecha. Aparece solo la primera vez que se abre el
            expediente tras crear al cliente, y da los dos caminos que siguen de verdad: seguir
            capturando gente, o corregir algo de lo que se acaba de escribir. */}
        {recienCreado && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-primary/20 bg-primary/5 px-4 py-2.5 sm:px-5 animate-in fade-in slide-in-from-top-1 duration-normal ease-out">
            <p className="flex items-center gap-2 text-xs font-semibold text-primary">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Cliente registrado. Aquí está su expediente.
            </p>
            <div className="flex items-center gap-2">
              {onRegistrarOtro && (
                <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={onRegistrarOtro}>
                  <UserPlus className="h-3.5 w-3.5" />
                  Registrar otro
                </Button>
              )}
              {cliente && (
                <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={() => onEditar(cliente)}>
                  <Pencil className="h-3.5 w-3.5" />
                  Editar
                </Button>
              )}
            </div>
          </div>
        )}


        {/* Cuerpo + panel lateral (paso 55). `relative` ancla el panel cuando cubre en móvil. */}
        <div className="relative flex min-h-0 flex-1">
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-muted/10 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-[260px_1fr] gap-5 items-start">
            {/* ======================================================== */}
            {/* COLUMNA IZQUIERDA: PERFIL Y ESTADO OPERATIVO */}
            {/* ======================================================== */}
            <div className="animate-in fade-in slide-in-from-bottom-1 duration-200 space-y-4 ease-out">
              {/* Tarjeta de Avatar y Badges */}
              <Card className="border bg-card shadow-sm text-center p-5 space-y-3 relative overflow-hidden">
                <div className="mx-auto h-28 w-28 rounded-full border-4 border-background shadow-md overflow-hidden bg-muted flex items-center justify-center">
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={cliente.nombreCompleto}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <UserRound className="h-14 w-14 text-muted-foreground/60" />
                  )}
                </div>

                <div className="space-y-1">
                  <div className="flex flex-wrap justify-center gap-1.5">
                    <Badge variant="secondary" className="px-2.5 py-0.5 text-xs font-semibold">
                      {TIPO_LABEL[cliente.tipoCliente]}
                    </Badge>
                    <Badge
                      variant={cliente.estatus === "Activo" ? "success" : "secondary"}
                      className="px-2.5 py-0.5 text-xs gap-1"
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${cliente.estatus === "Activo" ? "bg-success" : "bg-muted-foreground"}`} />
                      <span>{cliente.estatus}</span>
                    </Badge>
                  </div>
                </div>

                <div className="pt-2 border-t text-center">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    EXPEDIENTE ID
                  </p>
                  <div className="flex items-center justify-center gap-1 mt-0.5">
                    <span className="font-mono text-xs text-muted-foreground">{cliente.id}</span>
                    <button
                      type="button"
                      onClick={() => copiarTexto(cliente.id, "ID de cliente")}
                      aria-label="Copiar el ID del expediente"
                      className="area-tactil text-muted-foreground transition-colors hover:text-foreground p-0.5"
                      title="Copiar ID"
                    >
                      {copiadoCampo === "ID de cliente" ? (
                        <Check className="h-3 w-3 text-emerald-600" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </button>
                  </div>
                </div>
              </Card>

              {/* Relación operativa — una sola tarjeta agrupada (estilo "lista" de Ajustes) en vez de
                  tres tarjetas apiladas, para que la columna se sienta como un solo panel y no como
                  una pila de cajas repetidas. */}
              <Card className="animate-in fade-in slide-in-from-bottom-1 duration-200 delay-75 divide-y divide-border overflow-hidden ease-out">
                {/* 1. Parque Vehicular */}
                <div className="space-y-1.5 p-3.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    <span className="flex items-center gap-1.5">
                      <Car className="h-3.5 w-3.5 text-primary" />
                      Parque Vehicular
                    </span>
                    <Badge
                      variant="outline"
                      className="font-mono text-[11px] h-5 px-1.5"
                      title={
                        vehiculosActivos === vehiculosCliente.length
                          ? `${vehiculosCliente.length} unidad(es), todas activas`
                          : `${vehiculosActivos} activa(s) de ${vehiculosCliente.length} unidad(es)`
                      }
                    >
                      {vehiculosActivos === vehiculosCliente.length
                        ? vehiculosCliente.length
                        : `${vehiculosActivos}/${vehiculosCliente.length}`}
                    </Badge>
                  </div>
                  {vehiculosCliente.length > 0 ? (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {(mostrarTodasLasPlacas ? vehiculosCliente : vehiculosCliente.slice(0, 15)).map((v) => (
                        <span
                          key={v.id}
                          className="font-mono text-[11px] font-bold bg-muted px-1.5 py-0.5 rounded border"
                        >
                          {v.placas}
                        </span>
                      ))}
                      {/* El panel es un resumen: con 15 placas se reconoce al cliente; el resto
                          está a un toque (y completo en la pestaña Vehículos). */}
                      {vehiculosCliente.length > 15 && (
                        <button
                          type="button"
                          onClick={() => setMostrarTodasLasPlacas((v) => !v)}
                          className="rounded border border-dashed px-1.5 py-0.5 font-mono text-[11px] font-bold text-primary transition-colors duration-rapida hover:bg-accent"
                        >
                          {mostrarTodasLasPlacas ? "ver menos" : `+${vehiculosCliente.length - 15} más`}
                        </button>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground italic pt-1">Sin vehículos registrados</p>
                  )}
                </div>

                {/* 2. Estado Financiero */}
                <div className="space-y-1.5 p-3.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    <span className="flex items-center gap-1.5">
                      <Wallet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      Facturación Mensual
                    </span>
                  </div>
                  <div className="pt-0.5">
                    <p className="text-lg font-bold text-foreground">
                      {cuotaMensualTotal > 0 ? formatMoneda(cuotaMensualTotal) : "—"}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {unidadesConCuota > 0
                        ? `Total acumulado de ${unidadesConCuota} unidad(es) con cuota`
                        : "Sin cuota mensual fija"}
                    </p>
                  </div>

                  {/* ADEUDO — la pregunta que traía a esta pantalla y que obligaba a irse a Finanzas. */}
                  {cargandoRelacionados || !estadoCuenta ? (
                    <div className="flex items-center gap-1.5 pt-1 text-[11px] text-muted-foreground">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      <span>Calculando adeudo…</span>
                    </div>
                  ) : estadoCuenta.resumen.vehiculosFacturables === 0 ? (
                    <p className="pt-1 text-[11px] text-muted-foreground">
                      No genera adeudo: ninguna unidad tiene cuota configurada.
                    </p>
                  ) : estadoCuenta.resumen.vehiculosSinCalcular > 0 ? (
                    // Paso 53: sin inicializar no se muestra cifra — el aviso de Finanzas lo arregla en un clic.
                    <p className="pt-1 text-[11px] text-muted-foreground">
                      Adeudo sin calcular: inicializa el estado de cuenta en Finanzas.
                    </p>
                  ) : estadoCuenta.resumen.alCorriente ? (
                    <div className="flex items-center gap-1.5 pt-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span>Al corriente</span>
                    </div>
                  ) : (
                    <div className="space-y-1.5 pt-1">
                      <div className="rounded-lg border border-destructive/25 bg-destructive/5 p-2.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-destructive">Adeudo</p>
                        <p className="text-lg font-bold text-destructive">
                          {formatMoneda(estadoCuenta.resumen.montoAdeudado)}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {estadoCuenta.resumen.mesesAtrasoMax} mes
                          {estadoCuenta.resumen.mesesAtrasoMax === 1 ? "" : "es"} de atraso
                        </p>
                        <div className="space-y-0.5 pt-1.5">
                          {estadoCuenta.porVehiculo
                            .filter((x) => !x.estado.alCorriente)
                            .map(({ vehiculo, estado }) => (
                              <p key={vehiculo.id} className="text-[11px] leading-snug text-muted-foreground">
                                <span className="font-mono font-semibold text-foreground">{vehiculo.placas}</span>{" "}
                                debe {estado.periodosVencidos.map(etiquetaPeriodo).join(", ")}
                              </p>
                            ))}
                        </div>
                      </div>
                      {onRegistrarPago && cliente && (
                        <Button
                          size="sm"
                          className="h-8 w-full gap-1.5 text-xs"
                          onClick={() => onRegistrarPago(cliente)}
                        >
                          <Wallet className="h-3.5 w-3.5" />
                          <span>Registrar pago</span>
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                {/* 3. Geolocalización / Ficha Territorial */}
                <div className="space-y-2 p-3.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    <span className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-primary" />
                      Ficha Territorial
                    </span>
                    {cliente.lat && cliente.lng ? (
                      <span className="flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                        <CheckCircle2 className="h-3 w-3" />
                        Ubicado
                      </span>
                    ) : (
                      <span className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                        Pendiente
                      </span>
                    )}
                  </div>
                  {/* El botón solo aparece si el cliente ESTÁ ubicado: antes se ofrecía incluso
                      cuando decía «Pendiente», o sea justo cuando no está en el mapa. Y ahora lleva
                      al cliente, no al mapa genérico. */}
                  {cliente.lat != null && cliente.lng != null ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full text-xs h-8 gap-1.5 font-medium transition-transform active:scale-[0.98]"
                      onClick={() => {
                        onOpenChange(false);
                        navigate(`/mapa?cliente=${encodeURIComponent(cliente.id)}`);
                      }}
                    >
                      <Navigation className="h-3.5 w-3.5 text-primary" />
                      <span>Ver en mapa de flota</span>
                    </Button>
                  ) : (
                    <p className="text-[11px] text-muted-foreground">
                      Todavía no aparece en el mapa: falta ubicar su dirección.
                    </p>
                  )}
                </div>
              </Card>
            </div>

            {/* ======================================================== */}
            {/* COLUMNA DERECHA: DATOS DEL PADRÓN Y PESTAÑAS */}
            {/* ======================================================== */}
            <div className="animate-in fade-in slide-in-from-bottom-1 duration-200 delay-100 space-y-4 ease-out">
              {/* Card Superior: Barra de Acciones y Datos del Padrón */}
              <Card className="border bg-card shadow-sm">
                <div className="p-4 sm:p-5 border-b flex flex-wrap items-center justify-between gap-3 bg-muted/20">
                  <div className="flex items-center gap-2">
                    <FolderOpen className="h-4 w-4 text-primary" />
                    <span className="text-xs font-bold uppercase tracking-wider text-foreground">
                      Detalles del Cliente
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs gap-1.5 font-medium border-primary/30 hover:bg-primary/5 transition-transform active:scale-[0.98]"
                      onClick={() => onEditar(cliente)}
                    >
                      <Pencil className="h-3.5 w-3.5 text-primary" />
                      <span>Editar Datos</span>
                    </Button>
                  </div>
                </div>

                <CardContent className="p-5 space-y-5">
                  {/* Nombre Completo Grande */}
                  <div className="space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                      NOMBRE COMPLETO
                    </p>
                    <h2 className="text-xl sm:text-2xl font-black text-foreground tracking-tight">
                      {cliente.nombreCompleto}
                    </h2>
                    {cliente.empresaRazonSocial && (
                      <p className="text-sm font-semibold text-primary">
                        {cliente.empresaRazonSocial}
                      </p>
                    )}
                  </div>

                  {/* Grid de Campos Principales */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-3.5 pt-2 border-t">
                    {/* Teléfono */}
                    <div className="space-y-0.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                        <Phone className="h-3 w-3" />
                        Teléfono / WhatsApp
                      </p>
                      <div className="flex items-center gap-2">
                        <a
                          href={`tel:${cleanTel}`}
                          className="text-sm font-semibold text-foreground hover:underline font-mono"
                        >
                          {formatearTelefono(cliente.telefono)}
                        </a>
                        {cleanTel && (
                          <button
                            type="button"
                            onClick={() => setMensajeAbierto(true)}
                            className="area-tactil text-emerald-600 transition-colors hover:text-emerald-700 dark:text-emerald-400 p-0.5"
                            title="Enviar WhatsApp"
                            aria-label={`Enviar WhatsApp a ${cliente.nombreCompleto}`}
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Correo */}
                    <div className="space-y-0.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                        <Mail className="h-3 w-3" />
                        Correo Electrónico
                      </p>
                      <p className="text-sm font-medium text-foreground truncate">
                        {cliente.correo ? (
                          <a href={`mailto:${cliente.correo}`} className="hover:underline">
                            {cliente.correo}
                          </a>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </p>
                    </div>

                    {/* RFC */}
                    <div className="space-y-0.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                        <IdCard className="h-3 w-3" />
                        RFC
                      </p>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-sm font-semibold text-foreground">
                          {cliente.rfc || "—"}
                        </span>
                        {cliente.rfc && (
                          <button
                            type="button"
                            onClick={() => copiarTexto(cliente.rfc!, "RFC")}
                            aria-label="Copiar el RFC"
                            className="area-tactil text-muted-foreground transition-colors hover:text-foreground"
                          >
                            {copiadoCampo === "RFC" ? (
                              <Check className="h-3 w-3 text-emerald-600" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* CURP */}
                    <div className="space-y-0.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                        <IdCard className="h-3 w-3" />
                        CURP
                      </p>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-sm font-semibold text-foreground">
                          {cliente.curp || "—"}
                        </span>
                        {cliente.curp && (
                          <button
                            type="button"
                            onClick={() => copiarTexto(cliente.curp!, "CURP")}
                            aria-label="Copiar la CURP"
                            className="area-tactil text-muted-foreground transition-colors hover:text-foreground"
                          >
                            {copiadoCampo === "CURP" ? (
                              <Check className="h-3 w-3 text-emerald-600" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Fecha de Nacimiento */}
                    <div className="space-y-0.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        Fecha de Nacimiento
                      </p>
                      <p className="text-sm font-medium text-foreground">
                        {cliente.fechaNacimiento ? (
                          <>
                            {formatFecha(cliente.fechaNacimiento)}
                            {edadStr && (
                              <span className="ml-1 text-xs text-muted-foreground font-normal">
                                ({edadStr})
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </p>
                    </div>

                    {/* Cliente Desde */}
                    <div className="space-y-0.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        Cliente Desde
                      </p>
                      <p className="text-sm font-medium text-foreground">
                        {formatFecha(cliente.fechaCreacion)}
                      </p>
                    </div>
                  </div>

                  {/* Dirección Completa Destacada */}
                  <div className="rounded-lg border bg-muted/30 p-3 space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                      <MapPin className="h-3 w-3 text-primary" />
                      Dirección Registrada
                    </p>
                    <p className="text-sm font-medium text-foreground leading-relaxed">
                      {cliente.direccion || <span className="text-muted-foreground italic">Sin dirección registrada</span>}
                    </p>
                  </div>
                </CardContent>
              </Card>

              {/* Pestañas Inferiores: Vehículos, Evidencias, Pagos */}
              <Tabs
                value={activeTab}
                onValueChange={setActiveTab}
                className="animate-in fade-in slide-in-from-bottom-1 duration-200 delay-150 space-y-3 ease-out"
              >
                <div className="overflow-x-auto pt-3 pb-1">
                <TabsList className="w-max min-w-full sm:grid sm:w-full sm:grid-cols-3">
                  <TabsTrigger value="vehiculos" className="text-xs gap-1.5">
                    <Car className="h-3.5 w-3.5" />
                    <span>Vehículos ({vehiculosCliente.length})</span>
                  </TabsTrigger>
                  <TabsTrigger value="evidencias" className="text-xs gap-1.5">
                    <IdCard className="h-3.5 w-3.5" />
                    <span>Evidencias e INE</span>
                  </TabsTrigger>
                  <TabsTrigger value="pagos" className="text-xs gap-1.5">
                    <Wallet className="h-3.5 w-3.5" />
                    <span>Pagos ({pagosCliente.length})</span>
                  </TabsTrigger>
                </TabsList>
                </div>

                {/* TAB 1: VEHÍCULOS */}
                <TabsContent value="vehiculos" className="animate-in fade-in duration-200 ease-out">
                  <Card className="border bg-card shadow-sm overflow-hidden">
                    {/* La tabla desplaza DENTRO de su tarjeta (paso 45): con 25 unidades el diálogo
                        entero medía 1,700px y al llegar a la fila 10 ya no se veían ni las pestañas
                        ni los encabezados de columna. El encabezado va pegajoso, con fondo sólido. */}
                    <div className="p-0 max-h-[55vh] overflow-y-auto [&>div]:overflow-visible">
                      {/* móvil: Placas|Estatus */}
                      <Table className="col-movil-2 col-movil-4 col-movil-5 col-tableta-3">
                        <TableHeader className="[&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:bg-muted [&_th]:border-b">
                          <TableRow>
                            <TableHead>Placas</TableHead>
                            <TableHead>Marca y Modelo</TableHead>
                            <TableHead>Año</TableHead>
                            <TableHead>GPS Instalado</TableHead>
                            <TableHead>Cuota Mensual</TableHead>
                            <TableHead className="text-right">Estatus</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {cargandoRelacionados ? (
                            <TableRow>
                              <TableCell colSpan={6} className="py-8 text-center text-xs text-muted-foreground">
                                <span className="inline-flex items-center gap-2">
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  Cargando unidades…
                                </span>
                              </TableCell>
                            </TableRow>
                          ) : vehiculosCliente.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={6} className="py-8 text-center text-xs text-muted-foreground">
                                Este cliente aún no tiene vehículos registrados.
                              </TableCell>
                            </TableRow>
                          ) : (
                            vehiculosCliente.map((v) => {
                              const gps = v.gpsId ? gpsPorId.get(v.gpsId) : null;
                              return (
                                <TableRow
                                  key={v.id}
                                  data-fila-unidad={v.id}
                                  className={cn(
                                    "hover:bg-muted/30",
                                    unidadPanel?.vehiculoId === v.id && "bg-primary/5 ring-1 ring-inset ring-primary/30",
                                  )}
                                >
                                  {/*
                                    ⚠ ANTES ESTO ERA UN `onClick` EN EL `<tr>` (corregido en el paso 55). Una fila de
                                    tabla con onClick no existe para el teclado: no recibe foco, no responde a Enter y
                                    un lector de pantalla no la anuncia como algo que se pueda activar. Ahora cada
                                    celda que lleva a algún lado es un `<button>` de verdad, con su propia etiqueta —
                                    tres puertas al mismo panel: placas → resumen, GPS → equipo, cuota → cobro.
                                  */}
                                  <TableCell className="font-mono font-bold text-xs">
                                    <button
                                      type="button"
                                      onClick={(e) => abrirPanel(v.id, "resumen", e.currentTarget)}
                                      aria-label={`Ver la unidad ${v.placas}`}
                                      // min-h-11 en táctil (44 px, el mínimo cómodo) y compacto en escritorio,
                                      // donde el puntero es preciso y la tabla debe caber. Medido en el paso 55:
                                      // sin esto el botón quedaba en 26 px de alto en un teléfono.
                                      className="min-h-11 rounded border bg-muted px-2 py-1 transition-colors hover:border-primary/50 hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:min-h-0"
                                    >
                                      {v.placas}
                                    </button>
                                  </TableCell>
                                  <TableCell className="text-xs font-medium">
                                    {v.marca} {v.modelo}
                                    {v.numeroEconomico && (
                                      <span className="ml-1 text-muted-foreground">
                                        (#{v.numeroEconomico})
                                      </span>
                                    )}
                                  </TableCell>
                                  <TableCell className="text-xs text-muted-foreground font-mono">
                                    {v.anio}
                                  </TableCell>
                                  <TableCell className="text-xs">
                                    <button
                                      type="button"
                                      onClick={(e) => abrirPanel(v.id, "equipo", e.currentTarget)}
                                      aria-label={gps ? `Ver el equipo GPS de ${v.placas}, IMEI ${gps.imei}` : `${v.placas} no tiene GPS — ver detalle`}
                                      className="-mx-1 min-h-11 rounded px-1 py-1 text-left transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:min-h-0"
                                    >
                                      {gps ? (
                                        <span className="flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                                          <Radio className="h-3 w-3 shrink-0" />
                                          <span className="font-mono font-semibold">{gps.imei}</span>
                                        </span>
                                      ) : (
                                        <span className="italic text-muted-foreground">Sin GPS</span>
                                      )}
                                    </button>
                                  </TableCell>
                                  <TableCell className="font-mono text-xs font-medium">
                                    <button
                                      type="button"
                                      onClick={(e) => abrirPanel(v.id, "cobro", e.currentTarget)}
                                      aria-label={
                                        v.cuotaMensual
                                          ? `Ver el cobro de ${v.placas}, cuota ${formatMoneda(v.cuotaMensual)} al mes`
                                          : `${v.placas} no tiene cuota configurada — ver detalle`
                                      }
                                      className="-mx-1 min-h-11 rounded px-1 py-1 transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:min-h-0"
                                    >
                                      {v.cuotaMensual ? formatMoneda(v.cuotaMensual) : "—"}
                                    </button>
                                  </TableCell>
                                  <TableCell className="text-right">
                                    <Badge
                                      variant={
                                        v.estatus === "Activo"
                                          ? "success"
                                          : v.estatus === "En Taller"
                                          ? "warning"
                                          : "secondary"
                                      }
                                      className="text-[10px]"
                                    >
                                      {v.estatus}
                                    </Badge>
                                  </TableCell>
                                </TableRow>
                              );
                            })
                          )}
                        </TableBody>
                      </Table>
                    </div>
                  </Card>
                </TabsContent>

                {/* TAB 2: EVIDENCIAS */}
                <TabsContent value="evidencias" className="animate-in fade-in duration-200 ease-out">
                  <EvidenciasSection
                    parentCollection={COLLECTIONS.CLIENTES}
                    parentId={cliente.id}
                    grupos={GRUPOS_EVIDENCIAS_CLIENTE}
                  />
                </TabsContent>

                {/* TAB 3: PAGOS */}
                <TabsContent value="pagos" className="animate-in fade-in duration-200 ease-out">
                  <Card className="border bg-card shadow-sm overflow-hidden">
                    <div className="p-0 max-h-[55vh] overflow-y-auto [&>div]:overflow-visible">
                      {/* móvil: Fecha|Monto */}
                      <Table className="col-movil-2 col-movil-3 col-tableta-4">
                        <TableHeader className="[&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:bg-muted [&_th]:border-b">
                          <TableRow>
                            <TableHead>Fecha</TableHead>
                            <TableHead>Concepto</TableHead>
                            <TableHead>Período(s)</TableHead>
                            <TableHead>Método</TableHead>
                            <TableHead className="text-right">Monto</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {pagosCliente.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={5} className="py-8 text-center text-xs text-muted-foreground">
                                No hay pagos registrados para este cliente.
                              </TableCell>
                            </TableRow>
                          ) : (
                            pagosVisibles.map((p) => (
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
                    {pagosCliente.length > pagosVisibles.length && (
                      <button
                        type="button"
                        onClick={() => setVerTodosLosPagos(true)}
                        className="w-full border-t py-2.5 text-center text-xs font-semibold text-primary transition-colors duration-rapida hover:bg-accent"
                      >
                        Mostrar los {pagosCliente.length - pagosVisibles.length} pagos anteriores
                      </button>
                    )}
                  </Card>
                </TabsContent>
              </Tabs>
            </div>
          </div>
        </div>

          <PanelUnidad
            vehiculo={unidadPanel ? (vehiculosCliente.find((v) => v.id === unidadPanel.vehiculoId) ?? null) : null}
            gps={(() => {
              const v = unidadPanel ? vehiculosCliente.find((x) => x.id === unidadPanel.vehiculoId) : null;
              return v?.gpsId ? (gpsPorId.get(v.gpsId) ?? null) : null;
            })()}
            seccion={unidadPanel?.seccion ?? "resumen"}
            periodoHoy={periodoHoy}
            origenRef={origenPanel}
            onCerrar={() => setUnidadPanel(null)}
            onEditar={onEditarVehiculo}
            onExpedienteCompleto={onVerVehiculo}
          />
        </div>

        {/* Pie del Diálogo.
            En MÓVIL se esconde mientras el panel de una unidad cubre la pantalla (paso 55): estos
            botones son del CLIENTE («Eliminar», «Editar cliente») y mostrarlos encima del detalle
            de un vehículo confunde sobre a qué se aplican — además de comerse ~90 px de alto en un
            teléfono. En escritorio el expediente nunca se tapa, así que ahí siguen visibles. */}
        <div
          className={cn(
            "p-3 sm:p-4 border-t bg-card/80 backdrop-blur-md flex-wrap items-center justify-between gap-2",
            unidadPanel ? "hidden lg:flex" : "flex",
          )}
        >
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="transition-transform active:scale-[0.98]"
          >
            Cerrar Expediente
          </Button>

          <div className="flex flex-wrap items-center gap-2">
            {onEliminar && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onEliminar(cliente)}
                className="gap-1.5 text-muted-foreground transition-transform hover:text-destructive hover:bg-destructive/10 active:scale-[0.98]"
              >
                <Trash2 className="h-4 w-4" />
                <span>Eliminar</span>
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              onClick={() => onEditar(cliente)}
              className="gap-1.5 transition-transform active:scale-[0.98]"
            >
              <Pencil className="h-4 w-4" />
              <span>Editar cliente</span>
            </Button>
          </div>
        </div>
      </DialogContent>

      {/* WhatsApp con plantillas (paso 43): se apila encima del expediente. */}
      <MensajeWhatsAppDialog
        open={mensajeAbierto}
        onOpenChange={setMensajeAbierto}
        cliente={cliente}
        vehiculos={vehiculosCliente}
      />
    </Dialog>
  );
}
