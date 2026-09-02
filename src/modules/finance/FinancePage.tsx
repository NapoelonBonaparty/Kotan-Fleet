import { Fragment, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  CreditCard,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";

import { CargandoKotan } from "@/components/common/CargandoKotan";
import { PageContainer } from "@/components/layout/PageContainer";
import { useSearchParams } from "react-router-dom";

import { useFiltroEnUrl } from "@/hooks/useUrlEstado";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { cn } from "@/lib/utils";
import { PaymentFormDialog } from "@/modules/finance/PaymentFormDialog";
import { subscribeClientes } from "@/services/clienteService";
import { eliminarPago, recalcularEstadosCuenta, subscribePagos, subscribePagosDesde } from "@/services/pagoService";
import { CORTE_12_MESES, CORTE_MES_ACTUAL } from "@/lib/ventanas";
import { subscribeVehiculos } from "@/services/vehiculoService";
import { CONCEPTO_PAGO_LABELS, CONCEPTOS_PAGO, METODO_PAGO_LABELS, type Cliente, type ConceptoPago, type Pago, type Vehiculo, type MetodoPago } from "@/types";
import { calcularResumenFinanzas, etiquetaPeriodo, periodoDeFecha } from "@/utils/facturacion";
import { formatFecha, formatMoneda, incluyeTexto, normalizarTexto } from "@/utils/format";

type FiltroCuenta = "Todos" | "Atrasados" | "Al corriente";

/**
 * Módulo de Finanzas (Paso 8): registrar pagos ligados a cliente/vehículo(s), y ver de un vistazo
 * quién está al corriente y quién debe. Toda la lógica de atrasos vive en src/utils/facturacion.ts
 * — un vehículo solo "debe" si tiene cuotaMensual configurada (ver VehicleFormDialog).
 */
export default function FinancePage() {
  // La pestaña activa vive en la URL. Antes era `defaultValue` (no controlado): al ir a otro
  // módulo y volver, o al recargar, siempre se regresaba a la primera pestaña.
  const [pestana, setPestana] = useFiltroEnUrl<string>("tab", "cuenta");

  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);
  const [pagos, setPagos] = useState<Pago[]>([]);
  const [cargando, setCargando] = useState(true);
  // "Hoy" en formato "YYYY-MM" para comparar contra los períodos facturables — se fija al llegar
  // la primera instantánea de pagos, nunca directamente en un useMemo (ver facturacion.ts).
  const [periodoHoy, setPeriodoHoy] = useState<string | null>(null);

  const [busquedaCuenta, setBusquedaCuenta] = useState("");
  const [filtroCuenta, setFiltroCuenta] = useState<FiltroCuenta>("Todos");
  const [expandidos, setExpandidos] = useState<Set<string>>(new Set());

  const [busquedaPagos, setBusquedaPagos] = useState("");
  const [filtroConcepto, setFiltroConcepto] = useState<"Todos" | ConceptoPago>("Todos");

  const [dialogAbierto, setDialogAbierto] = useState(false);
  const [pagoEditando, setPagoEditando] = useState<Pago | null>(null);
  const [clienteParaNuevoPago, setClienteParaNuevoPago] = useState<string | undefined>(undefined);
  /** `?nuevoPago=<clienteId>`: se llega desde el adeudo del expediente de un cliente, con el registro
   *  de pago ya abierto y ese cliente puesto. Antes había que cambiar de módulo y volver a buscarlo
   *  en una lista sin buscador. */
  const [paramsUrl, setParamsUrl] = useSearchParams();
  const [pagoParaEliminar, setPagoParaEliminar] = useState<Pago | null>(null);
  /**
   * Cuánto historial de pagos está cargado (paso 53). Por defecto SOLO el mes en curso — que es
   * lo que los KPI enseñan — y los niveles siguientes se piden con un botón. La cartera vencida
   * NO depende de esto (sale del estado de cuenta de cada vehículo), así que recortar la ventana
   * no puede inventar deuda; solo decide cuántos renglones tiene la tabla de historial.
   */
  const [nivelHistorial, setNivelHistorial] = useState<"mes" | "12meses" | "todo">("mes");
  const [inicializando, setInicializando] = useState(false);
  const [eliminando, setEliminando] = useState(false);

  useEffect(() => {
    const clienteId = paramsUrl.get("nuevoPago");
    if (!clienteId) return;
    setPagoEditando(null);
    setClienteParaNuevoPago(clienteId);
    setDialogAbierto(true);
    // Se quita el parámetro para que recargar o cerrar y reabrir no vuelva a lanzar el diálogo.
    const siguiente = new URLSearchParams(window.location.search);
    siguiente.delete("nuevoPago");
    setParamsUrl(siguiente, { replace: true });
  }, [paramsUrl, setParamsUrl]);

  useEffect(() => {
    // Mismo arreglo que en Dashboard: se marcaba una vez por INSTANTÁNEA y no por fuente, así que
    // tres emisiones de `pagos` bastaban para dar Finanzas por cargada sin clientes ni vehículos —
    // y con la tabla de estado de cuenta vacía, que en cobranza se lee como "nadie debe nada".
    const fuentesListas = new Set<string>();
    function marcarLista(fuente: string) {
      fuentesListas.add(fuente);
      if (fuentesListas.size >= 3) setCargando(false);
    }
    function manejarError(error: unknown) {
      console.error(error);
      toast.error("No se pudo cargar la información de Finanzas.");
    }

    const unsubClientes = subscribeClientes((data) => {
      setClientes(data);
      marcarLista("clientes");
    }, manejarError);
    const unsubVehiculos = subscribeVehiculos((data) => {
      setVehiculos(data);
      marcarLista("vehiculos");
    }, manejarError);
    const alLlegarPagos = (data: Pago[]) => {
      setPagos(data);
      setPeriodoHoy(periodoDeFecha(new Date()));
      marcarLista("pagos");
    };
    // El nivel decide la consulta. Los cortes vienen de lib/ventanas.ts para que Reportes y esta
    // pantalla compartan el MISMO listener de Firestore cuando piden la misma ventana.
    const unsubPagos =
      nivelHistorial === "todo"
        ? subscribePagos(alLlegarPagos, manejarError)
        : subscribePagosDesde(nivelHistorial === "12meses" ? CORTE_12_MESES : CORTE_MES_ACTUAL, alLlegarPagos, manejarError);

    return () => {
      unsubClientes();
      unsubVehiculos();
      unsubPagos();
    };
  }, [nivelHistorial]);

  const clientesPorId = useMemo(() => new Map(clientes.map((c) => [c.id, c])), [clientes]);
  const vehiculosPorId = useMemo(() => new Map(vehiculos.map((v) => [v.id, v])), [vehiculos]);

  // Paso 53: la cartera sale del estado de cuenta denormalizado de los vehículos — esta pantalla
  // ya no necesita un solo documento de `pagos` para saber quién debe.
  const resumen = useMemo(
    () => (periodoHoy ? calcularResumenFinanzas(clientes, vehiculos, periodoHoy) : null),
    [clientes, vehiculos, periodoHoy],
  );

  /** Inicializa (o auto-repara) los estados de cuenta leyendo los pagos del servidor — el botón del aviso ámbar. */
  async function inicializarEstados() {
    setInicializando(true);
    try {
      const r = await recalcularEstadosCuenta(vehiculos);
      toast.success(
        r.vehiculosActualizados === 0
          ? "Los estados de cuenta ya estaban al día."
          : `Estado de cuenta inicializado: ${r.vehiculosActualizados} vehículos actualizados (leyendo ${r.pagosLeidos} pagos).`,
      );
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : "No se pudo inicializar el estado de cuenta.");
    } finally {
      setInicializando(false);
    }
  }

  const cobradoEsteMes = useMemo(() => {
    if (!periodoHoy) return 0;
    return pagos.filter((p) => periodoDeFecha(p.fechaPago.toDate()) === periodoHoy).reduce((sum, p) => sum + p.monto, 0);
  }, [pagos, periodoHoy]);

  /** «¿Y cómo pagaron?» — el desglose del mes por método, para el jefe de un vistazo (paso 46). */
  const cobradoPorMetodo = useMemo(() => {
    if (!periodoHoy) return [];
    const porMetodo = new Map<MetodoPago, number>();
    pagos
      .filter((p) => periodoDeFecha(p.fechaPago.toDate()) === periodoHoy)
      .forEach((p) => porMetodo.set(p.metodoPago, (porMetodo.get(p.metodoPago) ?? 0) + p.monto));
    return [...porMetodo.entries()].sort((a, b) => b[1] - a[1]);
  }, [pagos, periodoHoy]);

  const filasFiltradas = useMemo(() => {
    const texto = normalizarTexto(busquedaCuenta);
    return (resumen?.filas ?? [])
      .filter((f) => {
        if (filtroCuenta === "Atrasados" && f.resumen.alCorriente) return false;
        if (filtroCuenta === "Al corriente" && !f.resumen.alCorriente) return false;
        if (!texto) return true;
        return incluyeTexto(f.cliente.nombreCompleto, texto) || incluyeTexto((f.cliente.empresaRazonSocial ?? ""), texto);
      })
      .slice()
      .sort((a, b) => {
        if (a.resumen.alCorriente !== b.resumen.alCorriente) return a.resumen.alCorriente ? 1 : -1;
        return b.resumen.montoAdeudado - a.resumen.montoAdeudado;
      });
  }, [resumen, busquedaCuenta, filtroCuenta]);

  /** Se pintan por tandas: la lista completa son decenas de miles de nodos DOM. */
  const pagCuenta = usePaginacion(filasFiltradas);

  const pagosFiltrados = useMemo(() => {
    const texto = normalizarTexto(busquedaPagos);
    return pagos.filter((p) => {
      if (filtroConcepto !== "Todos" && p.concepto !== filtroConcepto) return false;
      if (!texto) return true;
      const cliente = clientesPorId.get(p.clienteId);
      return (
        incluyeTexto((cliente?.nombreCompleto ?? ""), texto) ||
        incluyeTexto((p.referencia ?? ""), texto) ||
        p.vehiculoIds.some((id) => incluyeTexto((vehiculosPorId.get(id)?.placas ?? ""), texto))
      );
    });
  }, [pagos, busquedaPagos, filtroConcepto, clientesPorId, vehiculosPorId]);

  /** Se pintan por tandas: la lista completa son decenas de miles de nodos DOM. */
  const pagPagos = usePaginacion(pagosFiltrados);

  /** Los cobros de cada cliente, más recientes primero (la suscripción ya llega ordenada por
   *  fechaPago desc). Sirve para el desplegable del estado de cuenta: «¿y qué me ha pagado?»
   *  sin cambiar de pestaña ni de módulo (paso 47). */
  const pagosPorCliente = useMemo(() => {
    const mapa = new Map<string, Pago[]>();
    pagos.forEach((p) => mapa.set(p.clienteId, [...(mapa.get(p.clienteId) ?? []), p]));
    return mapa;
  }, [pagos]);

  function alternarExpandido(clienteId: string) {
    setExpandidos((prev) => {
      const siguiente = new Set(prev);
      if (siguiente.has(clienteId)) siguiente.delete(clienteId);
      else siguiente.add(clienteId);
      return siguiente;
    });
  }

  function abrirNuevoPago(clienteId?: string) {
    setPagoEditando(null);
    setClienteParaNuevoPago(clienteId);
    setDialogAbierto(true);
  }

  function abrirEditarPago(pago: Pago) {
    setPagoEditando(pago);
    setClienteParaNuevoPago(undefined);
    setDialogAbierto(true);
  }

  async function handleConfirmarEliminar() {
    if (!pagoParaEliminar) return;
    setEliminando(true);
    try {
      await eliminarPago(pagoParaEliminar);
      toast.success("Pago eliminado y estado de cuenta actualizado.");
      setPagoParaEliminar(null);
    } catch (error) {
      console.error("Error al eliminar pago:", error);
      // El servicio explica el caso sin conexión (necesita releer del servidor); se muestra tal cual.
      toast.error(error instanceof Error ? error.message : "No se pudo eliminar el pago.");
    } finally {
      setEliminando(false);
    }
  }

  return (
    <PageContainer
      title="Finanzas"
      description="Mensualidades de monitoreo, quién está al corriente y quién debe."
      actions={
        <Button size="sm" onClick={() => abrirNuevoPago()}>
          <Plus className="h-4 w-4" />
          Registrar pago
        </Button>
      }
    >
      {resumen && resumen.vehiculosSinCalcular > 0 && (
        <Card className="mb-4 border-warning/50 bg-warning/5" data-aviso-inicializar="">
          <CardContent className="flex flex-wrap items-center gap-3 py-4">
            <AlertTriangle className="h-5 w-5 shrink-0 text-warning" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">Falta inicializar el estado de cuenta de {resumen.vehiculosSinCalcular} vehículo{resumen.vehiculosSinCalcular === 1 ? "" : "s"}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Es un paso de una sola vez: se leen los pagos ya registrados y cada vehículo guarda sus meses pagados. Hasta entonces,
                la cartera muestra «—» en lugar de una cifra incompleta. Necesita conexión.
              </p>
            </div>
            <Button size="sm" onClick={() => void inicializarEstados()} disabled={inicializando} className="gap-2">
              {inicializando && <Loader2 className="h-4 w-4 animate-spin" />}
              {inicializando ? "Inicializando…" : "Inicializar ahora"}
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Cartera vencida</CardTitle>
            <AlertTriangle className={cn("h-4 w-4", (resumen?.totalAdeudado ?? 0) > 0 ? "text-warning" : "text-muted-foreground")} />
          </CardHeader>
          <CardContent>
            <div className={cn("text-2xl font-bold", (resumen?.totalAdeudado ?? 0) > 0 && "text-warning")}>
              {resumen && resumen.vehiculosSinCalcular > 0 ? "—" : formatMoneda(resumen?.totalAdeudado ?? 0)}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {resumen && resumen.vehiculosSinCalcular > 0
                ? "se muestra al inicializar (aviso de arriba)"
                : resumen && resumen.clientesAtrasados > 0
                  ? `${resumen.clientesAtrasados} de ${resumen.clientesFacturables} clientes atrasados`
                  : "todos al corriente"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Cobrado este mes</CardTitle>
            <Wallet className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatMoneda(cobradoEsteMes)}</div>
            {cobradoPorMetodo.length > 0 ? (
              <div className="mt-1.5 flex flex-wrap gap-1.5" data-por-metodo="">
                {cobradoPorMetodo.map(([metodo, monto]) => (
                  <span key={metodo} className="rounded-full border bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                    {METODO_PAGO_LABELS[metodo]} <span className="font-mono font-semibold text-foreground">{formatMoneda(monto)}</span>
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-1 text-xs text-muted-foreground">suma de pagos con fecha de este mes</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Clientes facturados</CardTitle>
            <CreditCard className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{resumen?.clientesFacturables ?? 0}</div>
            <p className="mt-1 text-xs text-muted-foreground">con al menos un vehículo con cuota configurada</p>
          </CardContent>
        </Card>
      </div>

      <Tabs value={pestana} onValueChange={setPestana}>
        <TabsList>
          <TabsTrigger value="cuenta">
            <Wallet className="h-3.5 w-3.5" />
            Estado de cuenta
          </TabsTrigger>
          <TabsTrigger value="pagos">
            <CreditCard className="h-3.5 w-3.5" />
            Historial de pagos
          </TabsTrigger>
        </TabsList>

        <TabsContent value="cuenta">
          <Card>
            <CardContent className="space-y-4 pt-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative sm:max-w-sm sm:flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input value={busquedaCuenta} onChange={(e) => setBusquedaCuenta(e.target.value)} data-busqueda="" title="Atajo: tecla /" placeholder="Buscar cliente…" className="pl-9" />
                </div>
                <Select value={filtroCuenta} onValueChange={(v) => setFiltroCuenta(v as FiltroCuenta)}>
                  <SelectTrigger className="sm:w-44">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Todos">Todos</SelectItem>
                    <SelectItem value="Atrasados">Atrasados</SelectItem>
                    <SelectItem value="Al corriente">Al corriente</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <p className="text-xs text-muted-foreground">
                Solo se listan clientes con al menos un vehículo con cuota configurada — para agregar uno, edítalo desde Vehículos.
              </p>

              {/* MÓVIL: tarjetas, no tabla. En el celular la tabla dejaba cuatro columnas
                  apretadas y el botón de cobrar quedaba diminuto en la orilla — justo lo que hace
                  el cobrador todo el día, en la calle, con una mano (paso 47). Aquí cada cliente es
                  una tarjeta con su adeudo en grande y un botón de ancho completo. La tabla de
                  escritorio no se tocó: vive detrás de `hidden sm:block`. */}
              <div className="space-y-2 sm:hidden" data-tarjetas-movil="">
                {cargando && (
                  <div className="py-10 text-center text-sm text-muted-foreground">
                    <CargandoKotan tamano="sm" />
                  </div>
                )}
                {!cargando && filasFiltradas.length === 0 && (
                  <p className="py-10 text-center text-sm text-muted-foreground">
                    {resumen && resumen.clientesFacturables === 0
                      ? "Aún no hay ningún vehículo con cuota configurada."
                      : "No hay clientes que coincidan con los filtros."}
                  </p>
                )}
                {!cargando &&
                  pagCuenta.visibles.map((fila) => {
                    const expandido = expandidos.has(fila.cliente.id);
                    const cobros = pagosPorCliente.get(fila.cliente.id) ?? [];
                    return (
                      <div
                        key={fila.cliente.id}
                        className={cn(
                          "rounded-2xl border bg-card p-3.5 shadow-sm",
                          !fila.resumen.alCorriente && "border-warning/40 bg-warning/5",
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold">{fila.cliente.nombreCompleto}</p>
                            {fila.cliente.empresaRazonSocial && (
                              <p className="truncate text-xs text-muted-foreground">{fila.cliente.empresaRazonSocial}</p>
                            )}
                          </div>
                          <Badge variant={fila.resumen.vehiculosSinCalcular > 0 ? "outline" : fila.resumen.alCorriente ? "success" : "warning"} className="shrink-0">
                            {fila.resumen.vehiculosSinCalcular > 0
                              ? "Sin inicializar"
                              : fila.resumen.alCorriente
                                ? "Al corriente"
                                : `${fila.resumen.mesesAtrasoMax} mes${fila.resumen.mesesAtrasoMax === 1 ? "" : "es"}`}
                          </Badge>
                        </div>

                        <div className="mt-2.5 flex items-end justify-between gap-2">
                          <div>
                            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Adeudo</p>
                            <p className={cn("text-xl font-bold", !fila.resumen.alCorriente && "text-warning")}>
                              {fila.resumen.vehiculosSinCalcular > 0 ? "—" : formatMoneda(fila.resumen.montoAdeudado)}
                            </p>
                          </div>
                          <p className="pb-1 text-xs text-muted-foreground">
                            {fila.resumen.vehiculosFacturables} unidad{fila.resumen.vehiculosFacturables === 1 ? "" : "es"}
                          </p>
                        </div>

                        {/* Ancho completo y alto de dedo: es EL botón de esta pantalla en la calle. */}
                        <Button
                          variant={fila.resumen.alCorriente ? "outline" : "default"}
                          onClick={() => abrirNuevoPago(fila.cliente.id)}
                          className="mt-3 h-11 w-full gap-2 rounded-xl text-sm font-semibold"
                        >
                          <Wallet className="h-4 w-4" />
                          {fila.resumen.alCorriente ? "Registrar pago" : `Cobrar ${formatMoneda(fila.resumen.montoAdeudado)}`}
                        </Button>

                        <button
                          type="button"
                          onClick={() => alternarExpandido(fila.cliente.id)}
                          className="mt-1.5 flex h-9 w-full items-center justify-center gap-1 text-xs font-medium text-muted-foreground"
                        >
                          {expandido ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                          {expandido ? "Ocultar detalle" : "Ver unidades y cobros"}
                        </button>

                        {expandido && (
                          <div className="mt-1 space-y-2.5 border-t pt-2.5">
                            <div className="space-y-1">
                              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Sus unidades</p>
                              {fila.vehiculos.map(({ vehiculo, estado }) => (
                                <div key={vehiculo.id} className="flex items-center justify-between gap-2 text-xs">
                                  <span className="font-mono font-medium">{vehiculo.placas}</span>
                                  {estado.sinCalcular ? (
                                    <span className="text-muted-foreground">Sin inicializar</span>
                                  ) : estado.mesesAtrasados > 0 ? (
                                    <span className="text-right text-warning">{formatMoneda(estado.montoAdeudado)}</span>
                                  ) : (
                                    <span className="text-muted-foreground">Al corriente</span>
                                  )}
                                </div>
                              ))}
                            </div>
                            <div className="space-y-1">
                              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Últimos cobros</p>
                              {cobros.length === 0 ? (
                                <p className="text-xs italic text-muted-foreground">Todavía no se le ha registrado ningún pago.</p>
                              ) : (
                                cobros.slice(0, 3).map((p) => (
                                  <div key={p.id} className="flex items-center justify-between gap-2 text-xs">
                                    <span className="text-muted-foreground">{formatFecha(p.fechaPago)}</span>
                                    <span className="text-[10px] text-muted-foreground">{METODO_PAGO_LABELS[p.metodoPago]}</span>
                                    <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">{formatMoneda(p.monto)}</span>
                                  </div>
                                ))
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                {pagCuenta.hayMas && (
                  <Button variant="outline" onClick={pagCuenta.mostrarMas} className="h-11 w-full rounded-xl text-xs font-semibold">
                    Mostrar más clientes
                  </Button>
                )}
              </div>

              <div className="hidden rounded-md border sm:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead />
                      <TableHead>Cliente</TableHead>
                      <TableHead>Vehículos</TableHead>
                      <TableHead>Estatus</TableHead>
                      <TableHead>Atraso</TableHead>
                      <TableHead>Adeudo</TableHead>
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
                    {!cargando && filasFiltradas.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                          {resumen && resumen.clientesFacturables === 0
                            ? "Aún no hay ningún vehículo con cuota configurada."
                            : "No hay clientes que coincidan con los filtros."}
                        </TableCell>
                      </TableRow>
                    )}
                    {!cargando &&
                      pagCuenta.visibles.map((fila) => {
                        const expandido = expandidos.has(fila.cliente.id);
                        return (
                          <Fragment key={fila.cliente.id}>
                            <TableRow>
                              <TableCell className="w-8">
                                <Button variant="ghost" size="icon" className="area-tactil h-6 w-6" onClick={() => alternarExpandido(fila.cliente.id)}>
                                  {expandido ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                                  <span className="sr-only">Ver detalle</span>
                                </Button>
                              </TableCell>
                              <TableCell className="text-sm font-medium">
                                {fila.cliente.nombreCompleto}
                                {fila.cliente.empresaRazonSocial && (
                                  <div className="text-xs font-normal text-muted-foreground">{fila.cliente.empresaRazonSocial}</div>
                                )}
                              </TableCell>
                              <TableCell className="text-sm text-muted-foreground">{fila.resumen.vehiculosFacturables}</TableCell>
                              <TableCell>
                                <Badge variant={fila.resumen.vehiculosSinCalcular > 0 ? "outline" : fila.resumen.alCorriente ? "success" : "warning"}>
                                  {fila.resumen.vehiculosSinCalcular > 0 ? "Sin inicializar" : fila.resumen.alCorriente ? "Al corriente" : "Atrasado"}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-sm text-muted-foreground">
                                {fila.resumen.mesesAtrasoMax > 0 ? `${fila.resumen.mesesAtrasoMax} mes${fila.resumen.mesesAtrasoMax === 1 ? "" : "es"}` : "—"}
                              </TableCell>
                              <TableCell className="text-sm font-medium">{fila.resumen.vehiculosSinCalcular > 0 ? "—" : formatMoneda(fila.resumen.montoAdeudado)}</TableCell>
                              <TableCell className="text-right">
                                {/* Era `variant="ghost"`: sin fondo ni borde, se leía como texto de la
                                    tabla y nadie lo tomaba por botón. Ahora es un botón de verdad, y
                                    dice lo que hace según el caso: cobrar lo vencido, o registrar un
                                    cobro suelto de quien está al corriente. */}
                                <Button
                                  size="sm"
                                  variant={fila.resumen.alCorriente ? "outline" : "default"}
                                  onClick={() => abrirNuevoPago(fila.cliente.id)}
                                  className="h-8 rounded-lg px-3 text-xs font-semibold"
                                >
                                  {fila.resumen.alCorriente ? "Registrar pago" : `Cobrar ${formatMoneda(fila.resumen.montoAdeudado)}`}
                                </Button>
                              </TableCell>
                            </TableRow>
                            {expandido && (
                              <TableRow>
                                <TableCell />
                                <TableCell colSpan={6} className="bg-muted/20 py-3">
                                  <div className="grid gap-4 sm:grid-cols-2">
                                    <div className="space-y-1.5">
                                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Sus unidades</p>
                                      {fila.vehiculos.map(({ vehiculo, estado }) => (
                                        <div key={vehiculo.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                          <span className="font-mono font-medium">{vehiculo.placas}</span>
                                          <span className="text-muted-foreground">{formatMoneda(estado.cuotaMensual)}/mes</span>
                                          {estado.mesesAtrasados > 0 ? (
                                            <span className="text-warning">
                                              Debe {estado.periodosVencidos.map(etiquetaPeriodo).join(", ")} — {formatMoneda(estado.montoAdeudado)}
                                            </span>
                                          ) : (
                                            <span className="text-muted-foreground">Al corriente</span>
                                          )}
                                        </div>
                                      ))}
                                    </div>

                                    {/* Los últimos cobros, aquí mismo: la pregunta que seguía después
                                        de «¿cuánto debe?» era «¿y qué me ha pagado?», y obligaba a
                                        cambiar de pestaña y buscarlo a mano (paso 47). */}
                                    <div className="space-y-1.5" data-cobros-cliente="">
                                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Últimos cobros</p>
                                      {(pagosPorCliente.get(fila.cliente.id) ?? []).length === 0 ? (
                                        <p className="text-xs italic text-muted-foreground">Todavía no se le ha registrado ningún pago.</p>
                                      ) : (
                                        <>
                                          {(pagosPorCliente.get(fila.cliente.id) ?? []).slice(0, 5).map((p) => (
                                            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                              <span className="text-muted-foreground">{formatFecha(p.fechaPago)}</span>
                                              <span className="rounded-full border bg-background px-1.5 py-0.5 text-[10px] font-medium">
                                                {METODO_PAGO_LABELS[p.metodoPago]}
                                              </span>
                                              <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                                                {formatMoneda(p.monto)}
                                              </span>
                                            </div>
                                          ))}
                                          {(pagosPorCliente.get(fila.cliente.id) ?? []).length > 5 && (
                                            <p className="text-[11px] text-muted-foreground">
                                              y {(pagosPorCliente.get(fila.cliente.id) ?? []).length - 5} más — están todos en la pestaña «Historial de pagos».
                                            </p>
                                          )}
                                        </>
                                      )}
                                    </div>
                                  </div>
                                </TableCell>
                              </TableRow>
                            )}
                          </Fragment>
                        );
                      })}
                    <FilaMostrarMas columnas={6} paginacion={pagCuenta} que="clientes" />
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="pagos">
          <Card>
            <CardContent className="space-y-4 pt-6">
              {/* Cuánto historial está cargado (paso 53). El default es el mes en curso: la tabla
                  del día a día. Los botones piden más SOLO cuando alguien lo necesita — así una
                  colección que crece para siempre no se descarga entera en cada apertura. */}
              <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 px-3 py-2" data-nivel-historial="">
                <p className="min-w-0 flex-1 text-xs text-muted-foreground">
                  {nivelHistorial === "todo"
                    ? <>Mostrando <span className="font-semibold text-foreground">todo el historial</span> ({pagos.length} pagos).</>
                    : nivelHistorial === "12meses"
                      ? <>Mostrando los últimos <span className="font-semibold text-foreground">12 meses</span> ({pagos.length} pagos). La búsqueda solo busca en lo cargado.</>
                      : <>Mostrando <span className="font-semibold text-foreground">el mes en curso</span> ({pagos.length} pagos). La búsqueda solo busca en lo cargado.</>}
                </p>
                {nivelHistorial === "mes" && (
                  <Button variant="outline" size="sm" className="h-8 rounded-lg text-xs" onClick={() => setNivelHistorial("12meses")}>
                    Cargar 12 meses
                  </Button>
                )}
                {nivelHistorial !== "todo" && (
                  <Button variant="outline" size="sm" className="h-8 rounded-lg text-xs" onClick={() => setNivelHistorial("todo")}>
                    Cargar todo el historial
                  </Button>
                )}
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative sm:max-w-sm sm:flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={busquedaPagos}
                    onChange={(e) => setBusquedaPagos(e.target.value)}
                    data-busqueda="" title="Atajo: tecla /" placeholder="Buscar por cliente, placa o referencia…"
                    className="pl-9"
                  />
                </div>
                <Select value={filtroConcepto} onValueChange={(v) => setFiltroConcepto(v as "Todos" | ConceptoPago)}>
                  <SelectTrigger className="sm:w-48">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Todos">Todos los conceptos</SelectItem>
                    {CONCEPTOS_PAGO.map((c) => (
                      <SelectItem key={c} value={c}>
                        {CONCEPTO_PAGO_LABELS[c]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="overflow-x-auto rounded-md border">
                {/* móvil: Fecha|Cliente|Monto|Acciones */}
                <Table className="col-movil-4 col-tableta-3 col-tableta-5 col-tableta-7">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Fecha</TableHead>
                      <TableHead>Cliente</TableHead>
                      <TableHead>Vehículo(s)</TableHead>
                      <TableHead>Concepto</TableHead>
                      <TableHead>Período(s)</TableHead>
                      <TableHead>Monto</TableHead>
                      <TableHead>Método</TableHead>
                      <TableHead className="text-right">Acciones</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {cargando && (
                      <TableRow>
                        <TableCell colSpan={8} className="py-10 text-center text-sm text-muted-foreground">
                          <CargandoKotan tamano="sm" />
                        </TableCell>
                      </TableRow>
                    )}
                    {!cargando && pagosFiltrados.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={8} className="py-10 text-center text-sm text-muted-foreground">
                          {busquedaPagos
                            ? "No hay pagos que coincidan con la búsqueda en lo cargado."
                            : nivelHistorial === "todo"
                              ? "Aún no hay pagos registrados."
                              : "Sin pagos en el período cargado — usa «Cargar todo el historial» para ver los anteriores."}
                        </TableCell>
                      </TableRow>
                    )}
                    {!cargando &&
                      pagPagos.visibles.map((p) => {
                        const cliente = clientesPorId.get(p.clienteId);
                        const placas = p.vehiculoIds.map((id) => vehiculosPorId.get(id)?.placas ?? "—").join(", ");
                        return (
                          <TableRow key={p.id}>
                            <TableCell className="text-sm text-muted-foreground">{formatFecha(p.fechaPago)}</TableCell>
                            <TableCell className="text-sm">{cliente?.nombreCompleto ?? "—"}</TableCell>
                            <TableCell className="font-mono text-sm text-muted-foreground">{placas || "General"}</TableCell>
                            <TableCell className="text-sm">{CONCEPTO_PAGO_LABELS[p.concepto]}</TableCell>
                            <TableCell className="text-sm text-muted-foreground">{p.periodos.map(etiquetaPeriodo).join(", ") || "—"}</TableCell>
                            <TableCell className="text-sm font-medium">{formatMoneda(p.monto)}</TableCell>
                            <TableCell className="text-sm text-muted-foreground">{METODO_PAGO_LABELS[p.metodoPago]}</TableCell>
                            <TableCell className="text-right">
                              <div className="flex items-center justify-end gap-1">
                                <Button variant="ghost" size="icon" onClick={() => abrirEditarPago(p)} title="Editar pago" className="h-8 w-8">
                                  <Pencil className="h-4 w-4" />
                                  <span className="sr-only">Editar</span>
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => setPagoParaEliminar(p)}
                                  title="Eliminar pago"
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
                    <FilaMostrarMas columnas={8} paginacion={pagPagos} que="pagos" />
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <PaymentFormDialog
        open={dialogAbierto}
        onOpenChange={setDialogAbierto}
        pago={pagoEditando}
        clientes={clientes}
        vehiculos={vehiculos}
        periodoHoy={periodoHoy}
        clienteIdInicial={clienteParaNuevoPago}
      />

      {/* Diálogo de confirmación para eliminar pago */}
      <Dialog
        open={!!pagoParaEliminar}
        onOpenChange={(open) => {
          if (!open && !eliminando) setPagoParaEliminar(null);
        }}
      >
        <DialogContent className="max-w-md">
          {pagoParaEliminar && (() => {
            const cliente = clientesPorId.get(pagoParaEliminar.clienteId);
            return (
              <>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2 text-destructive">
                    <Trash2 className="h-5 w-5" />
                    <span>Eliminar Registro de Pago</span>
                  </DialogTitle>
                  <DialogDescription className="text-left pt-2 space-y-3">
                    <span className="block text-sm text-foreground">
                      ¿Estás seguro de que deseas eliminar este pago de{" "}
                      <span className="font-semibold text-foreground">{formatMoneda(pagoParaEliminar.monto)}</span>{" "}
                      ({CONCEPTO_PAGO_LABELS[pagoParaEliminar.concepto]}) del cliente{" "}
                      <span className="font-semibold text-foreground">{cliente?.nombreCompleto ?? "—"}</span>?
                    </span>
                    <span className="block rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-xs text-muted-foreground">
                      Esta acción eliminará el comprobante del historial y recalculará el estado de cuenta del cliente en tiempo real.
                    </span>
                  </DialogDescription>
                </DialogHeader>

                <DialogFooter className="gap-2 sm:gap-0 pt-2">
                  <Button
                    variant="outline"
                    onClick={() => setPagoParaEliminar(null)}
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
                    <span>Eliminar pago</span>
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
