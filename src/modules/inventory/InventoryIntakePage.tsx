import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  Car,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  History,
  Loader2,
  SatelliteDish,
  PackageCheck,
  Package,
  PackagePlus,
  Smartphone,
  Pencil,
  Plus,
  Radio,
  Save,
  Search,
  SlidersHorizontal,
  Trash2,
  Wrench,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { CargandoKotan } from "@/components/common/CargandoKotan";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { PageContainer } from "@/components/layout/PageContainer";
import { QuickScanBar } from "@/components/scanner/QuickScanBar";
import { CamaraEscaner } from "@/components/scanner/CamaraEscaner";
import { hayCamaraDisponible } from "@/utils/camara";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FilaMostrarMas } from "@/components/common/FilaMostrarMas";
import { ConsumiblesSection } from "./ConsumiblesSection";
import { SimsSection } from "./SimsSection";
import { usePaginacion } from "@/hooks/usePaginacion";
import { useFiltroEnUrl } from "@/hooks/useUrlEstado";
import { cn } from "@/lib/utils";
import { mensajeErrorFirestore } from "@/utils/erroresFirestore";
import { CabeceraTabla, type DireccionOrden } from "@/components/common/CabeceraTabla";
import { ChipsFiltros, type ChipFiltro } from "@/components/common/ChipsFiltros";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { GpsFormDialog } from "@/modules/inventory/GpsFormDialog";
import { GpsHistoryDialog } from "@/modules/inventory/GpsHistoryDialog";
import { GpsStatusDialog } from "@/modules/inventory/GpsStatusDialog";
import { BatchRowEditDialog } from "@/modules/inventory/BatchRowEditDialog";
import { eliminarDispositivoGps, imeiExists, registrarIngresoLote, subscribeDispositivosGps, marcarQueReporto } from "@/services/gpsService";
import { subscribeUsuarios } from "@/services/usuarioService";
import { subscribeVehiculos } from "@/services/vehiculoService";
import { playBeep } from "@/utils/beep";
import { formatFecha, incluyeTexto, normalizarTexto } from "@/utils/format";
import { isStandard15DigitImei, isValidImei } from "@/utils/validators";
import {
  ESTATUS_GPS_LABELS,
  MARCAS_GPS,
  type DispositivoGps,
  type EstatusGPS,
  type MarcaGPS,
  type Usuario,
  type Vehiculo,
} from "@/types";

type RowStatus = "verificando" | "nuevo" | "duplicado_lote" | "duplicado_bd" | "invalido";

interface ScanRow {
  id: number;
  imei: string;
  marca: string;
  status: RowStatus;
}

const STATUS_CONFIG: Record<RowStatus, { label: string; variant: "success" | "destructive" | "warning" | "secondary" }> = {
  verificando: { label: "Verificando…", variant: "secondary" },
  nuevo: { label: "Listo para guardar", variant: "success" },
  duplicado_lote: { label: "Duplicado en lote", variant: "destructive" },
  duplicado_bd: { label: "Ya registrado en BD", variant: "destructive" },
  invalido: { label: "Formato inválido", variant: "warning" },
};

const ESTATUS_BADGE_VARIANT: Record<EstatusGPS, "success" | "default" | "warning" | "destructive" | "secondary"> = {
  EN_STOCK: "success",
  INSTALADO: "default",
  EN_REPARACION: "warning",
  BAJA_DEFECTUOSO: "destructive",
  EXTRAVIADO: "secondary",
};

export default function InventoryIntakePage() {
  const [activeTab, setActiveTab] = useFiltroEnUrl<string>("tab", "inventario");

  // Estado general de Inventario
  const [dispositivos, setDispositivos] = useState<DispositivoGps[]>([]);
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [cargando, setCargando] = useState(true);

  // Filtros de búsqueda
  /** A la URL igual que en Clientes, Vehículos y Mantenimientos (paso 58): vivían en `useState`
   *  y se perdían al cambiar de pestaña o recargar. */
  const [busqueda, setBusqueda] = useFiltroEnUrl<string>("q", "");
  const [filtroEstatus, setFiltroEstatus] = useFiltroEnUrl<"Todos" | EstatusGPS>("estatus", "Todos");
  const [filtroMarca, setFiltroMarca] = useFiltroEnUrl<string>("marca", "Todas");
  const [ordenClave, setOrdenClave] = useFiltroEnUrl<"" | "imei" | "modelo" | "estatus" | "fecha">("orden", "");
  const [ordenDir, setOrdenDir] = useFiltroEnUrl<DireccionOrden>("dir", "asc");

  // Modales
  const [formOpen, setFormOpen] = useState(false);
  const [gpsEditando, setGpsEditando] = useState<DispositivoGps | null>(null);
  const [statusOpen, setStatusOpen] = useState(false);
  const [gpsParaEstatus, setGpsParaEstatus] = useState<DispositivoGps | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [gpsParaHistorial, setGpsParaHistorial] = useState<DispositivoGps | null>(null);
  const [gpsParaEliminar, setGpsParaEliminar] = useState<DispositivoGps | null>(null);
  const [eliminando, setEliminando] = useState(false);

  // Estado del Escáner Masivo
  const [marcaMasiva, setMarcaMasiva] = useState<MarcaGPS>("Coban");
  const [modeloDetalleMasivo, setModeloDetalleMasivo] = useState("");
  const [rows, setRows] = useState<ScanRow[]>([]);
  const [guardandoLote, setGuardandoLote] = useState(false);
  const [rowParaEditar, setRowParaEditar] = useState<{ id: number; imei: string; marca: string } | null>(null);
  const [editRowOpen, setEditRowOpen] = useState(false);
  const idCounter = useRef(0);
  const [camaraAbierta, setCamaraAbierta] = useState(false);
  const [confirmarVaciar, setConfirmarVaciar] = useState(false);
  /**
   * Códigos ya tomados en este lote. Es un ref y NO estado, a propósito: handleScan lo consulta y lo
   * reserva de forma SÍNCRONA, antes de cualquier await. Con `rows` (estado) la comprobación leía la
   * foto del render actual, así que dos disparos seguidos de la pistola con el mismo código pasaban
   * los dos el filtro y terminaban escribiéndose dos veces en el mismo lote — justo lo que la
   * comprobación existe para evitar. `liberarCodigos` lo mantiene en sincronía al quitar filas.
   */
  const codigosEnLote = useRef<Set<string>>(new Set());

  function reservarCodigo(codigo: string): boolean {
    const clave = codigo.trim().toLowerCase();
    if (codigosEnLote.current.has(clave)) return false;
    codigosEnLote.current.add(clave);
    return true;
  }

  function liberarCodigos(imeis: string[]) {
    imeis.forEach((imei) => codigosEnLote.current.delete(imei.trim().toLowerCase()));
  }

  // Copiado al portapapeles
  const [copiadoId, setCopiadoId] = useState<string | null>(null);

  useEffect(() => {
    const unsubGps = subscribeDispositivosGps(
      (data) => {
        setDispositivos(data);
        setCargando(false);
      },
      (error) => {
        console.error(error);
        toast.error("No se pudo sincronizar el inventario de GPS.");
        setCargando(false);
      }
    );
    const unsubVehiculos = subscribeVehiculos(setVehiculos, console.error);
    const unsubUsuarios = subscribeUsuarios(setUsuarios, console.error);

    return () => {
      unsubGps();
      unsubVehiculos();
      unsubUsuarios();
    };
  }, []);

  const vehiculosPorId = useMemo(() => new Map(vehiculos.map((v) => [v.id, v])), [vehiculos]);
  const usuariosPorId = useMemo(() => new Map(usuarios.map((u) => [u.uid, u])), [usuarios]);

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

  // Lógica del escáner masivo
  const nuevosEnLote = useMemo(() => rows.filter((r) => r.status === "nuevo"), [rows]);
  const erroresEnLote = useMemo(() => rows.filter((r) => r.status !== "nuevo" && r.status !== "verificando"), [rows]);

  function getMarcaLoteActual() {
    if (marcaMasiva === "Otro") {
      return modeloDetalleMasivo.trim() || "Otro";
    }
    return modeloDetalleMasivo.trim() ? `${marcaMasiva} ${modeloDetalleMasivo.trim()}` : marcaMasiva;
  }

  async function handleScan(rawCode: string) {
    const code = rawCode.trim();
    if (!code) return;

    const id = ++idCounter.current;
    const marcaActual = getMarcaLoteActual();

    // 1. Reservar el código en el lote actual. Síncrono y antes de cualquier await: es lo que hace
    //    que dos disparos seguidos del mismo código no puedan colarse los dos.
    if (!reservarCodigo(code)) {
      playBeep(false);
      toast.warning(`El código "${code}" ya fue escaneado en este lote.`);
      return;
    }

    // 2. Validar formato
    if (!isValidImei(code)) {
      playBeep(false);
      setRows((prev) => [{ id, imei: code, marca: marcaActual, status: "invalido" }, ...prev]);
      toast.error(`Formato inválido para "${code}" (debe tener entre 8 y 20 caracteres).`);
      return;
    }

    // 3. Agregar temporalmente en "verificando"
    setRows((prev) => [{ id, imei: code, marca: marcaActual, status: "verificando" }, ...prev]);

    // 4. Validar contra Firestore
    try {
      const existeEnBD = await imeiExists(code);
      if (existeEnBD) {
        setRows((prev) => prev.map((r) => (r.id === id ? { ...r, status: "duplicado_bd" } : r)));
        playBeep(false);
        toast.error(`El IMEI "${code}" ya se encuentra registrado en el inventario.`);
      } else {
        setRows((prev) => prev.map((r) => (r.id === id ? { ...r, status: "nuevo" } : r)));
        playBeep(true);
      }
    } catch (error) {
      console.error(error);
      setRows((prev) => prev.map((r) => (r.id === id ? { ...r, status: "duplicado_bd" } : r)));
      toast.error("No se pudo validar el IMEI contra Firestore.");
    }
  }

  async function handleGuardarLote() {
    if (nuevosEnLote.length === 0) return;
    setGuardandoLote(true);

    try {
      await registrarIngresoLote(
        nuevosEnLote.map((r) => ({
          imei: r.imei,
          marcaModelo: r.marca,
        }))
      );
      toast.success(`${nuevosEnLote.length} dispositivo(s) agregados correctamente al stock.`);
      // Conservar únicamente filas que tenían error o limpiar si todas eran válidas
      liberarCodigos(nuevosEnLote.map((r) => r.imei));
      setRows((prev) => prev.filter((r) => r.status !== "nuevo"));
    } catch (error) {
      console.error(error);
      toast.error("Error al guardar el lote. Revisa tu conexión a internet.");
    } finally {
      setGuardandoLote(false);
    }
  }

  /** Vaciar la lista destruye un lote que puede llevar 50 lecturas sin guardar. Antes lo hacía de
   *  un clic, sin preguntar y sin siquiera un toast. */
  function vaciarLote() {
    codigosEnLote.current.clear();
    setRows([]);
    setConfirmarVaciar(false);
    toast.info("Se vació la lista de lecturas.");
  }

  function handleEliminarFila(id: number) {
    setRows((prev) => {
      liberarCodigos(prev.filter((r) => r.id === id).map((r) => r.imei));
      return prev.filter((r) => r.id !== id);
    });
    toast.info("Elemento retirado de la lista.");
  }

  function handleLimpiarErrores() {
    setRows((prev) => {
      const seVan = prev.filter((r) => r.status !== "nuevo" && r.status !== "verificando");
      liberarCodigos(seVan.map((r) => r.imei));
      return prev.filter((r) => r.status === "nuevo" || r.status === "verificando");
    });
    toast.success("Se eliminaron las lecturas con error o duplicadas.");
  }

  async function handleGuardarEdicionFila(id: number, newImei: string, newMarca: string) {
    const imeiAnterior = rows.find((r) => r.id === id)?.imei ?? "";

    if (!isValidImei(newImei)) {
      liberarCodigos([imeiAnterior]);
      reservarCodigo(newImei);
      setRows((prev) =>
        prev.map((r) => (r.id === id ? { ...r, imei: newImei, marca: newMarca, status: "invalido" } : r))
      );
      toast.error("El nuevo código tiene un formato inválido.");
      return;
    }

    const duplicadoOtro = rows.some((r) => r.id !== id && r.imei.toLowerCase() === newImei.toLowerCase());
    if (duplicadoOtro) {
      setRows((prev) =>
        prev.map((r) => (r.id === id ? { ...r, imei: newImei, marca: newMarca, status: "duplicado_lote" } : r))
      );
      toast.error("El IMEI ya existe en otra fila de este lote.");
      return;
    }

    liberarCodigos([imeiAnterior]);
    reservarCodigo(newImei);

    try {
      const existeEnBD = await imeiExists(newImei);
      setRows((prev) =>
        prev.map((r) =>
          r.id === id
            ? { ...r, imei: newImei, marca: newMarca, status: existeEnBD ? "duplicado_bd" : "nuevo" }
            : r
        )
      );
      if (existeEnBD) toast.error(`El IMEI "${newImei}" ya se encuentra registrado en el inventario.`);
      else toast.success("Fila actualizada correctamente.");
    } catch (error) {
      // ANTES: este catch dejaba la fila en "nuevo" y en silencio, o sea, marcaba como lista para
      // guardar una fila cuyo IMEI NO se pudo verificar — y podía ya existir en el inventario. La
      // misma falla en handleScan se maneja al revés. Ahora se comportan igual: la fila NO entra al
      // lote y la persona se entera.
      console.error(error);
      setRows((prev) =>
        prev.map((r) => (r.id === id ? { ...r, imei: newImei, marca: newMarca, status: "duplicado_bd" } : r))
      );
      toast.error("No se pudo validar el IMEI contra Firestore. La fila queda fuera del lote.");
    }
  }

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
    <PageContainer
      title="Inventario"
      description="Equipos GPS, líneas SIM, consumibles de instalación y alta masiva con pistola escáner."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {activeTab === "inventario" && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setActiveTab("masivo")}
                className="gap-1.5"
              >
                <PackagePlus className="h-4 w-4 text-primary" />
                <span>Recepción Masiva</span>
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  setGpsEditando(null);
                  setFormOpen(true);
                }}
                className="gap-1.5"
              >
                <Plus className="h-4 w-4" />
                <span>Nuevo GPS</span>
              </Button>
            </>
          )}

          {activeTab === "masivo" && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  // Si no hay nada capturado que se pueda perder, no vale la pena la fricción.
                  if (nuevosEnLote.length === 0) vaciarLote();
                  else setConfirmarVaciar(true);
                }}
                disabled={rows.length === 0 || guardandoLote}
                className="gap-1.5"
              >
                <Trash2 className="h-4 w-4" />
                <span>Limpiar lista</span>
              </Button>
              <Button
                size="sm"
                onClick={handleGuardarLote}
                disabled={nuevosEnLote.length === 0 || guardandoLote}
                className="gap-1.5"
              >
                {guardandoLote ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                <span>Guardar lote ({nuevosEnLote.length})</span>
              </Button>
            </>
          )}
        </div>
      }
    >
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <div className="overflow-x-auto pt-3 pb-1">
          <TabsList className="w-max min-w-full sm:w-fit sm:min-w-0">
            <TabsTrigger value="inventario" className="gap-2">
              <Radio className="h-4 w-4" />
              <span>GPS ({metricas.total})</span>
            </TabsTrigger>
            <TabsTrigger value="consumibles" className="gap-2">
              <Package className="h-4 w-4" />
              <span>Consumibles</span>
            </TabsTrigger>
            <TabsTrigger value="sims" className="gap-2">
              <Smartphone className="h-4 w-4" />
              <span>Líneas SIM</span>
            </TabsTrigger>
            <TabsTrigger value="masivo" className="gap-2">
              <PackagePlus className="h-4 w-4" />
              <span>Alta masiva {rows.length > 0 && `(${rows.length})`}</span>
            </TabsTrigger>
          </TabsList>
        </div>

        {/* ======================================================== */}
        {/* PESTAÑA 1: CONTROL GENERAL DE INVENTARIO */}
        {/* ======================================================== */}
        <TabsContent value="inventario" className="space-y-4">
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
                              <div className="flex justify-center gap-2">
                                <Button size="sm" onClick={() => setFormOpen(true)}>
                                  <Plus className="mr-1 h-4 w-4" />
                                  Registrar primer GPS
                                </Button>
                                <Button size="sm" variant="outline" onClick={() => setActiveTab("masivo")}>
                                  <PackagePlus className="mr-1 h-4 w-4" />
                                  Recepción masiva
                                </Button>
                              </div>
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
                                    setGpsEditando(gps);
                                    setFormOpen(true);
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
        </TabsContent>

        {/* ======================================================== */}
        {/* PESTAÑA: CONSUMIBLES — cable, arneses, relés. Modelo por CANTIDAD, no por pieza  */}
        {/* serializada: ver el comentario de cabecera en types/articulo.ts.                 */}
        {/* ======================================================== */}
        <TabsContent value="consumibles" className="space-y-4">
          <ConsumiblesSection />
        </TabsContent>

        {/* ======================================================== */}
        {/* PESTAÑA: LÍNEAS SIM — los chips, aparte del equipo que los lleva puesto, porque   */}
        {/* una línea sobrevive al rastreador. Ver types/sim.ts.                             */}
        {/* ======================================================== */}
        <TabsContent value="sims" className="space-y-4">
          <SimsSection />
        </TabsContent>

        {/* ======================================================== */}
        {/* PESTAÑA 2: RECEPCIÓN MASIVA POR PISTOLA ESCÁNER */}
        {/* ======================================================== */}
        <TabsContent value="masivo" className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base font-semibold">Dar de alta muchos GPS de una vez</CardTitle>
                  <CardDescription>
                    Para cuando llega un pedido: dispara la pistola a la etiqueta de cada equipo, revisa la lista que se va
                    armando y guárdalos todos juntos. Es esto o abrir el formulario cincuenta veces.
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2 rounded-full border bg-muted/40 px-3 py-1 text-xs text-muted-foreground">
                  <span className="flex h-2 w-2 rounded-full bg-success" />
                  <span className="font-medium text-foreground">Escáner activo</span>
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              {/* Controles de marca y barra de captura */}
              <div className="grid gap-3 sm:grid-cols-[220px_1fr_1fr] sm:items-end bg-muted/20 p-3 rounded-lg border">
                <div className="space-y-1.5">
                  <Label htmlFor="marcaMasiva" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Marca predeterminada
                  </Label>
                  <Select value={marcaMasiva} onValueChange={(v) => setMarcaMasiva(v as MarcaGPS)}>
                    <SelectTrigger id="marcaMasiva">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {MARCAS_GPS.map((m) => (
                        <SelectItem key={m} value={m}>
                          {m}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="modeloDetalleMasivo" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Modelo / Detalle para el lote
                  </Label>
                  <Input
                    id="modeloDetalleMasivo"
                    placeholder="Ej. TK-303G / FMB920 (opcional)"
                    value={modeloDetalleMasivo}
                    onChange={(e) => setModeloDetalleMasivo(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5 order-first sm:order-none">
                  <Label htmlFor="lectorImei" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Lector de Código de Barras / IMEI
                  </Label>
                  <QuickScanBar id="lectorImei" onScan={handleScan} />
                  {/* Pistola USB, teclado… y ahora la cámara del celular, que es lo que trae en la
                      mano quien está junto al vehículo. Mismo `handleScan`: las mismas validaciones,
                      el mismo beep y el mismo control de duplicados. */}
                  {hayCamaraDisponible() && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full gap-1.5"
                      onClick={() => setCamaraAbierta(true)}
                    >
                      <Camera className="h-3.5 w-3.5" />
                      Escanear con la cámara
                    </Button>
                  )}
                </div>
              </div>

              {/* Barra de Resumen de Lecturas */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-card border p-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-foreground">Lote actual:</span>
                    <Badge variant="secondary" className="font-mono text-xs">
                      {rows.length} total
                    </Badge>
                  </div>
                  <Badge variant="success" className="gap-1 text-xs">
                    <CheckCircle2 className="h-3 w-3" />
                    <span>{nuevosEnLote.length} listos para guardar</span>
                  </Badge>
                  {erroresEnLote.length > 0 && (
                    <Badge variant="destructive" className="gap-1 text-xs">
                      <XCircle className="h-3 w-3" />
                      <span>{erroresEnLote.length} duplicados o con error</span>
                    </Badge>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {erroresEnLote.length > 0 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={handleLimpiarErrores}
                      className="text-xs text-destructive hover:bg-destructive/10"
                    >
                      <Trash2 className="mr-1 h-3.5 w-3.5" />
                      Quitar duplicados / errores
                    </Button>
                  )}
                </div>
              </div>

              {/* Tabla de Lecturas Masivas */}
              <div className="rounded-md border overflow-hidden">
                {/* móvil: IMEI leído|Estatus de Verificación|Acciones */}
                <Table className="col-movil-1 col-movil-3">
                  <TableHeader>
                    <TableRow className="bg-muted/40">
                      <TableHead className="w-12 text-center">#</TableHead>
                      <TableHead>IMEI / Código Leído</TableHead>
                      <TableHead>Marca / Modelo Asignado</TableHead>
                      <TableHead>Estatus de Verificación</TableHead>
                      <TableHead className="text-right">Acciones</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} className="py-12 text-center text-sm text-muted-foreground">
                          <div className="flex flex-col items-center justify-center gap-2">
                            <Radio className="h-8 w-8 text-primary/40" />
                            <p className="font-medium text-foreground">Aún no hay lecturas en este lote</p>
                            <p className="text-xs text-muted-foreground max-w-sm">
                              Apunta la pistola escáner al código de barras del dispositivo o escribe el IMEI en la caja superior.
                            </p>
                          </div>
                        </TableCell>
                      </TableRow>
                    ) : (
                      rows.map((row, index) => (
                        <TableRow
                          key={row.id}
                          className={
                            row.status === "duplicado_bd" || row.status === "duplicado_lote"
                              ? "bg-destructive/5"
                              : row.status === "invalido"
                              ? "bg-amber-500/5"
                              : "hover:bg-muted/30"
                          }
                        >
                          <TableCell className="text-center font-mono text-xs text-muted-foreground">
                            {rows.length - index}
                          </TableCell>
                          <TableCell className="font-mono font-semibold text-sm">
                            {row.imei}
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {row.marca}
                          </TableCell>
                          <TableCell>
                            <Badge variant={STATUS_CONFIG[row.status].variant}>
                              {STATUS_CONFIG[row.status].label}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-muted-foreground hover:text-foreground"
                                onClick={() => {
                                  setRowParaEditar(row);
                                  setEditRowOpen(true);
                                }}
                                title="Editar fila (corregir IMEI o marca)"
                                aria-label="Editar esta lectura del lote"
                              >
                                <Edit3 className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-destructive hover:bg-destructive/10"
                                onClick={() => handleEliminarFila(row.id)}
                                title="Quitar del lote"
                                aria-label="Quitar esta lectura del lote"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* MODAL: CREAR O EDITAR GPS */}
      <CamaraEscaner
        abierto={camaraAbierta}
        onOpenChange={setCamaraAbierta}
        onLeer={handleScan}
        titulo="Escanear equipos con la cámara"
        descripcion="Apunta al código de barras del IMEI. Cada lectura entra al lote de abajo con las mismas validaciones que la pistola lectora."
      />

      <GpsFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        gps={gpsEditando}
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

      {/* MODAL: EDITAR FILA EN LOTE MASIVO */}
      <BatchRowEditDialog
        open={editRowOpen}
        onOpenChange={setEditRowOpen}
        row={rowParaEditar}
        onSave={handleGuardarEdicionFila}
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

      <ConfirmDialog
        open={confirmarVaciar}
        onOpenChange={setConfirmarVaciar}
        peligro
        titulo="Vaciar la lista de lecturas"
        descripcion={
          <>
            Se van a descartar <span className="font-semibold">{nuevosEnLote.length}</span> lectura(s) válida(s) que
            todavía no se han guardado en el inventario.
          </>
        }
        aviso="No hay forma de recuperarlas: habría que volver a escanear cada equipo. Si lo que quieres es quitar solo las lecturas con error, usa «Limpiar errores»."
        textoConfirmar="Sí, vaciar la lista"
        textoCancelar="Mejor no"
        onConfirmar={vaciarLote}
      />
    </PageContainer>
  );
}
