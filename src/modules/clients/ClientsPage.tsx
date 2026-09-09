import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Car,
  FilterX,
  FolderOpen,
  Loader2,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Radio,
  Search,
  Trash2,
  UserCheck,
  UserRound,
  Users,
  UserX,
  X,
  ChevronRight,
} from "lucide-react";
import { toast } from "sonner";

import { useNavigate } from "react-router-dom";

import { CargandoKotan } from "@/components/common/CargandoKotan";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { useExpedienteEnUrl, useFiltroEnUrl } from "@/hooks/useUrlEstado";
import { PageContainer } from "@/components/layout/PageContainer";
import { Badge } from "@/components/ui/badge";
import { BadgeEstatus } from "@/components/common/BadgeEstatus";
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
import { CabeceraTabla, type DireccionOrden } from "@/components/common/CabeceraTabla";
import { ChipsFiltros, type ChipFiltro } from "@/components/common/ChipsFiltros";
import { FilaMostrarMas } from "@/components/common/FilaMostrarMas";
import { usePaginacion } from "@/hooks/usePaginacion";
import { cn } from "@/lib/utils";
import { ClientDetailDialog } from "@/modules/clients/ClientDetailDialog";
import { ClientFormDialog } from "@/modules/clients/ClientFormDialog";
import { avatarInmediato, clienteTieneFoto, eliminarCliente, setEstatusCliente, subscribeClientes } from "@/services/clienteService";
import { subscribeVehiculos } from "@/services/vehiculoService";
import { VehicleFormDialog } from "@/modules/vehicles/VehicleFormDialog";
import { coincideTelefono, incluyeTexto, normalizarTexto } from "@/utils/format";
import type { Cliente, EstatusCliente, TipoCliente, Vehiculo } from "@/types";

/** Cómo se lee cada filtro de documentación en un chip — el valor crudo («SinINE») no se entiende. */
const ETIQUETA_DOC: Record<string, string> = {
  ConVehiculos: "Con unidades",
  SinVehiculos: "Sin unidades",
  ConINE: "Con INE",
  SinINE: "Pendiente de INE",
  Geolocalizado: "Geolocalizado",
  SinGeolocalizar: "Sin geolocalizar",
};

const TIPO_BADGE: Record<TipoCliente, string> = {
  Particular: "Particular",
  Flotillero: "Flotillero",
  Empresarial: "Empresarial",
};

/**
 * Valor de filtro que NO es un tipo del catálogo: significa «Flotillero O Empresarial» (paso 65).
 *
 * EL ERROR QUE ARREGLA: el recuadro «Flotillas / Emp.» SIEMPRE contó los dos tipos juntos, pero al
 * pulsarlo aplicaba `tipo = "Flotillero"`, un solo tipo. En un padrón real —19 clientes, 4
 * particulares y 15 empresas— el recuadro decía 15 y la tabla salía vacía: «Mostrando 0 de 19».
 * No era el filtro el que fallaba, era que contaba una cosa y filtraba otra. Ahora el recuadro
 * filtra exactamente lo que cuenta, y los tipos sueltos siguen disponibles por separado.
 *
 * Va como constante y no como literal suelto porque lo usan cinco lugares (el recuadro, su
 * resaltado, `pasaFiltros`, el desplegable y la cabecera de la columna); si divergieran volvería
 * a pasar justo lo que este cambio corrige.
 */
const FLOTILLA_EMP = "FlotillaEmp";
const ETIQUETA_FLOTILLA_EMP = "Flotillas y empresas";

/** ¿Este cliente entra en el cubo «Flotillas / Emp.»? Una sola definición para contar y filtrar. */
function esFlotillaOEmpresa(c: Cliente) {
  return c.tipoCliente === "Flotillero" || c.tipoCliente === "Empresarial";
}

type FiltroEstatus = "Todos" | EstatusCliente;
type FiltroTipo = "Todos" | TipoCliente | typeof FLOTILLA_EMP;
type FiltroDocumentacion = "Todos" | "ConINE" | "SinINE" | "Geolocalizado" | "SinGeolocalizar" | "ConVehiculos" | "SinVehiculos";
/** Por qué columna se ordena. "" = el orden natural del servidor (por nombre, como llega). */
type ClaveOrden = "" | "nombre" | "tipo" | "flota" | "estatus";
type Agrupacion = "ninguno" | "tipo" | "estatus";

export default function ClientsPage() {
  const navigate = useNavigate();
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);
  /** Editar una unidad desde el panel lateral del expediente (paso 55), sin cambiar de módulo. */
  const [vehiculoEditando, setVehiculoEditando] = useState<Vehiculo | null>(null);
  const [cargando, setCargando] = useState(true);

  // Filtros con valor por defecto "Todos"
  // Los filtros viven en la URL: así sobreviven a ir y volver, a recargar, y la vista filtrada se
  // puede compartir tal cual. Ver src/hooks/useUrlEstado.ts.
  const [busqueda, setBusqueda] = useFiltroEnUrl<string>("q", "");
  const [filtroEstatus, setFiltroEstatus] = useFiltroEnUrl<FiltroEstatus>("estatus", "Todos");
  const [filtroTipo, setFiltroTipo] = useFiltroEnUrl<FiltroTipo>("tipo", "Todos");
  const [filtroDoc, setFiltroDoc] = useFiltroEnUrl<FiltroDocumentacion>("doc", "Todos");
  /**
   * Orden, densidad y agrupación viven en la URL igual que los filtros (paso 56): así una vista
   * armada —«los flotilleros, de más a menos unidades»— se puede compartir por WhatsApp y
   * sobrevive a recargar y a ir y volver.
   *
   * NOTA (paso 57): los botones de agrupar y compactar se quitaron de la barra por decisión de
   * diseño, pero la capacidad sigue viva y se lee de la URL (`?grupo=tipo`, `?densidad=compacto`).
   * Por eso aquí solo se toma el valor y no el setter. Volver a exponerlas es agregar el control;
   * la lógica de abajo no hay que reescribirla.
   */
  const [ordenClave, setOrdenClave] = useFiltroEnUrl<ClaveOrden>("orden", "");
  const [ordenDir, setOrdenDir] = useFiltroEnUrl<DireccionOrden>("dir", "asc");
  const [compacto] = useFiltroEnUrl<string>("densidad", "");
  const [agrupacion] = useFiltroEnUrl<Agrupacion>("grupo", "ninguno");
  const esCompacto = compacto === "compacto";

  const [dialogAbierto, setDialogAbierto] = useState(false);
  const [clienteEditando, setClienteEditando] = useState<Cliente | null>(null);
  /** Expediente abierto = `?expediente=<id>`. Se resuelve contra la lista viva, así que además deja
   *  de ser una foto congelada (ver la nota en useUrlEstado.ts). */
  const expediente = useExpedienteEnUrl(clientes);
  const clienteViendoDetalle = expediente.seleccionado;
  /** A qué expediente volver cuando se cierre el formulario de edición. */
  const [volverAlExpediente, setVolverAlExpediente] = useState<string | null>(null);
  /** Id del cliente recién dado de alta: el expediente se abre con la barra de «Registrar otro». */
  const [recienCreadoId, setRecienCreadoId] = useState<string | null>(null);
  /** El expediente se está viendo ENCIMA del formulario (un parecido, desde el aviso de duplicado). */
  const [detalleSobreFormulario, setDetalleSobreFormulario] = useState(false);
  const [clienteParaEliminar, setClienteParaEliminar] = useState<Cliente | null>(null);
  /** Desactivar saca al cliente de las listas activas; reactivar no le hace daño a nadie. Se
   *  pregunta solo al desactivar. `cambiandoEstatus` además bloquea el doble clic. */
  const [clienteParaDesactivar, setClienteParaDesactivar] = useState<Cliente | null>(null);
  const [cambiandoEstatus, setCambiandoEstatus] = useState(false);
  const [eliminando, setEliminando] = useState(false);

  useEffect(() => {
    const unsubClientes = subscribeClientes(
      (data) => {
        setClientes(data);
        setCargando(false);
      },
      (error) => {
        console.error(error);
        toast.error("No se pudo cargar la lista de clientes.");
        setCargando(false);
      }
    );

    const unsubVehiculos = subscribeVehiculos(
      (data) => setVehiculos(data),
      (error) => console.error("Error al cargar vehículos:", error)
    );

    return () => {
      unsubClientes();
      unsubVehiculos();
    };
  }, []);

  // Mapeo de vehículos por ID de cliente
  const vehiculosPorCliente = useMemo(() => {
    const map = new Map<string, Vehiculo[]>();
    for (const v of vehiculos) {
      const list = map.get(v.clienteId) ?? [];
      list.push(v);
      map.set(v.clienteId, list);
    }
    return map;
  }, [vehiculos]);

  // Conteo para KPIs
  const stats = useMemo(() => {
    const total = clientes.length;
    const activos = clientes.filter((c) => c.estatus === "Activo").length;
    const inactivos = clientes.filter((c) => c.estatus === "Inactivo").length;
    const particulares = clientes.filter((c) => c.tipoCliente === "Particular").length;
    const flotillas = clientes.filter(esFlotillaOEmpresa).length;
    const conVehiculos = clientes.filter((c) => (vehiculosPorCliente.get(c.id)?.length ?? 0) > 0).length;

    return { total, activos, inactivos, particulares, flotillas, conVehiculos };
  }, [clientes, vehiculosPorCliente]);

  const hayFiltrosActivos = busqueda !== "" || filtroEstatus !== "Todos" || filtroTipo !== "Todos" || filtroDoc !== "Todos";

  function limpiarFiltros() {
    setBusqueda("");
    setFiltroEstatus("Todos");
    setFiltroTipo("Todos");
    setFiltroDoc("Todos");
  }

  /**
   * ¿Este cliente pasa los filtros? Se saca a una función suelta —y no queda enterrada dentro del
   * useMemo— porque la usan DOS cosas: la lista filtrada y los contadores de cada opción. Si
   * estuviera duplicada, un cambio en la regla dejaría los números mintiendo (paso 56).
   *
   * `omitir` deja fuera un filtro a propósito: para contar cuántos habría en «Empresarial» hay
   * que aplicar todos los demás filtros PERO no el de tipo — si no, la opción que no está elegida
   * siempre contaría cero. Es el conteo por facetas de toda la vida.
   */
  const pasaFiltros = useCallback(
    (c: Cliente, omitir?: "estatus" | "tipo" | "doc" | "busqueda") => {
      if (omitir !== "estatus" && filtroEstatus !== "Todos" && c.estatus !== filtroEstatus) return false;
      if (omitir !== "tipo" && filtroTipo !== "Todos") {
        // «FlotillaEmp» abarca dos tipos; los demás valores son un tipo exacto del catálogo.
        const coincide = filtroTipo === FLOTILLA_EMP ? esFlotillaOEmpresa(c) : c.tipoCliente === filtroTipo;
        if (!coincide) return false;
      }

      if (omitir !== "doc" && filtroDoc !== "Todos") {
        const tieneIne = clienteTieneFoto(c);
        const tieneGeo = Boolean(c.lat && c.lng);
        const cantAutos = vehiculosPorCliente.get(c.id)?.length ?? 0;

        if (filtroDoc === "ConINE" && !tieneIne) return false;
        if (filtroDoc === "SinINE" && tieneIne) return false;
        if (filtroDoc === "Geolocalizado" && !tieneGeo) return false;
        if (filtroDoc === "SinGeolocalizar" && tieneGeo) return false;
        if (filtroDoc === "ConVehiculos" && cantAutos === 0) return false;
        if (filtroDoc === "SinVehiculos" && cantAutos > 0) return false;
      }

      if (omitir === "busqueda") return true;
      const texto = normalizarTexto(busqueda);
      if (!texto) return true;
      return (
        incluyeTexto(c.nombreCompleto, texto) ||
        // El teléfono se compara solo por dígitos: la app lo PINTA como «961 123 4567» y quien
        // busca copia justo eso, pero el valor guardado no tiene espacios. Antes no encontraba nada.
        coincideTelefono(c.telefono, busqueda) ||
        incluyeTexto((c.rfc ?? ""), texto) ||
        incluyeTexto((c.curp ?? ""), texto) ||
        incluyeTexto((c.correo ?? ""), texto) ||
        incluyeTexto((c.direccion ?? ""), texto) ||
        incluyeTexto((c.empresaRazonSocial ?? ""), texto)
      );
    },
    [busqueda, filtroEstatus, filtroTipo, filtroDoc, vehiculosPorCliente],
  );

  const clientesFiltrados = useMemo(() => {
    const lista = clientes.filter((c) => pasaFiltros(c));
    const claveGrupo = (c: Cliente) => (agrupacion === "tipo" ? c.tipoCliente : agrupacion === "estatus" ? c.estatus : "");
    if (!ordenClave && agrupacion === "ninguno") return lista;

    const signo = ordenDir === "asc" ? 1 : -1;
    const autos = (c: Cliente) => vehiculosPorCliente.get(c.id)?.length ?? 0;
    // `localeCompare` con "es" para que la Ñ y los acentos queden donde un hispanohablante los
    // busca; `sort` sobre una copia porque `filter` ya devolvió un arreglo nuevo, pero el orden
    // debe ser estable y explícito.
    return [...lista].sort((a, b) => {
      // Agrupar es, en el fondo, ordenar primero por la clave del grupo: así los grupos salen
      // contiguos y la paginación que ya existía sigue sirviendo tal cual (paso 56).
      if (agrupacion !== "ninguno") {
        const g = claveGrupo(a).localeCompare(claveGrupo(b), "es");
        if (g !== 0) return g;
      }
      switch (ordenClave) {
        case "flota":
          // A igual número de unidades, por nombre: si no, dos clientes con 2 autos se barajan
          // en cada render y la lista "salta" sola.
          return (autos(a) - autos(b)) * signo || a.nombreCompleto.localeCompare(b.nombreCompleto, "es");
        case "tipo":
          return a.tipoCliente.localeCompare(b.tipoCliente, "es") * signo || a.nombreCompleto.localeCompare(b.nombreCompleto, "es");
        case "estatus":
          return a.estatus.localeCompare(b.estatus, "es") * signo || a.nombreCompleto.localeCompare(b.nombreCompleto, "es");
        case "nombre":
          return a.nombreCompleto.localeCompare(b.nombreCompleto, "es") * signo;
        default:
          return a.nombreCompleto.localeCompare(b.nombreCompleto, "es");
      }
    });
  }, [clientes, pasaFiltros, ordenClave, ordenDir, vehiculosPorCliente, agrupacion]);

  /** Lo que está filtrando ahora, para pintarlo como chips quitables uno por uno. */
  const chipsActivos: ChipFiltro[] = [
    busqueda ? { campo: "Buscando", valor: busqueda, onQuitar: () => setBusqueda("") } : null,
    filtroEstatus !== "Todos" ? { campo: "Estatus", valor: filtroEstatus, onQuitar: () => setFiltroEstatus("Todos") } : null,
    filtroTipo !== "Todos"
      ? { campo: "Tipo", valor: filtroTipo === FLOTILLA_EMP ? ETIQUETA_FLOTILLA_EMP : filtroTipo, onQuitar: () => setFiltroTipo("Todos") }
      : null,
    filtroDoc !== "Todos" ? { campo: "Filtro", valor: ETIQUETA_DOC[filtroDoc], onQuitar: () => setFiltroDoc("Todos") } : null,
  ].filter((c): c is ChipFiltro => c !== null);

  /** A qué grupo pertenece un cliente según la agrupación elegida. */
  const claveDeGrupo = useCallback(
    (c: Cliente) => (agrupacion === "tipo" ? c.tipoCliente : agrupacion === "estatus" ? c.estatus : ""),
    [agrupacion],
  );

  /** Cuántos hay en cada grupo, contados sobre lo FILTRADO (no sobre el total): el encabezado
   *  debe describir lo que se está viendo. */
  const conteoPorGrupo = useMemo(() => {
    const m = new Map<string, number>();
    if (agrupacion !== "ninguno") clientesFiltrados.forEach((c) => m.set(claveDeGrupo(c), (m.get(claveDeGrupo(c)) ?? 0) + 1));
    return m;
  }, [clientesFiltrados, agrupacion, claveDeGrupo]);

  /** Grupos plegados. Es estado efímero de la vista, no va a la URL: nadie comparte «con
   *  Particular plegado». */
  const [gruposPlegados, setGruposPlegados] = useState<Set<string>>(new Set());

  /** Elegir orden desde una cabecera. Repetir la misma opción lo QUITA — así se vuelve al orden
   *  natural sin tener que adivinar dónde está el "sin orden". */
  function aplicarOrden(clave: string, direccion: DireccionOrden) {
    if (ordenClave === clave && ordenDir === direccion) {
      setOrdenClave("");
      return;
    }
    setOrdenClave(clave as ClaveOrden);
    setOrdenDir(direccion);
  }

  /** Cuántos clientes quedarían con cada opción, contando los demás filtros pero no el propio. */
  function contar(omitir: "estatus" | "tipo" | "doc", cumple: (c: Cliente) => boolean) {
    return clientes.filter((c) => pasaFiltros(c, omitir) && cumple(c)).length;
  }

  /** Se pintan por tandas: la lista completa son decenas de miles de nodos DOM. */
  const pagClientes = usePaginacion(clientesFiltrados);

  function abrirNuevo() {
    setClienteEditando(null);
    setDialogAbierto(true);
  }

  function abrirEditar(cliente: Cliente, desdeExpediente = false) {
    setVolverAlExpediente(desdeExpediente ? cliente.id : null);
    setClienteEditando(cliente);
    setDialogAbierto(true);
  }

  /** Al cerrar el formulario, si se había entrado desde un expediente, se regresa a él. Antes se
   *  aterrizaba en la tabla, lejos de donde uno estaba trabajando. */
  function cerrarFormulario(abierto: boolean) {
    setDialogAbierto(abierto);
    if (abierto) return;
    const volverA = volverAlExpediente;
    setVolverAlExpediente(null);
    if (volverA) expediente.abrir({ id: volverA });
  }

  function abrirDetalle(cliente: Cliente) {
    expediente.abrir(cliente);
  }

  function pedirToggleEstatus(cliente: Cliente) {
    if (cliente.estatus === "Activo") {
      setClienteParaDesactivar(cliente);
      return;
    }
    void toggleEstatus(cliente);
  }

  async function toggleEstatus(cliente: Cliente) {
    const nuevo: EstatusCliente = cliente.estatus === "Activo" ? "Inactivo" : "Activo";
    setCambiandoEstatus(true);
    try {
      await setEstatusCliente(cliente.id, nuevo);
      toast.success(nuevo === "Activo" ? "Cliente reactivado." : "Cliente desactivado.");
      setClienteParaDesactivar(null);
    } catch (error) {
      console.error(error);
      toast.error("No se pudo actualizar el estatus del cliente.");
    } finally {
      setCambiandoEstatus(false);
    }
  }

  async function handleConfirmarEliminar() {
    if (!clienteParaEliminar) return;
    const autos = vehiculosPorCliente.get(clienteParaEliminar.id) ?? [];
    if (autos.length > 0) {
      toast.error("No se puede eliminar un cliente con vehículos asociados.");
      return;
    }

    setEliminando(true);
    try {
      await eliminarCliente(clienteParaEliminar.id);
      toast.success(`Cliente "${clienteParaEliminar.nombreCompleto}" eliminado del sistema.`);
      setClienteParaEliminar(null);
    } catch (error) {
      console.error("Error al eliminar cliente:", error);
      toast.error("No se pudo eliminar el cliente.");
    } finally {
      setEliminando(false);
    }
  }

  return (
    <PageContainer
      title="Clientes"
      description="Padrón general de particulares, flotillas y empresas dadas de alta en KOTAN."
      actions={
        <Button size="sm" onClick={abrirNuevo} className="gap-1.5">
          <Plus className="h-4 w-4" />
          <span>Nuevo cliente</span>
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
            setFiltroDoc("Todos");
          }}
          className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
            filtroEstatus === "Todos" && filtroTipo === "Todos" && filtroDoc === "Todos"
              ? "bg-primary/10 border-primary shadow-sm"
              : "bg-card hover:bg-muted/50"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Total</span>
            <Users className="h-4 w-4 text-muted-foreground" />
          </div>
          <p className="text-xl font-bold mt-1">{stats.total}</p>
          <p className="text-[10px] text-muted-foreground">Padrón completo</p>
        </button>

        <button
          type="button"
          onClick={() => setFiltroEstatus(filtroEstatus === "Activo" ? "Todos" : "Activo")}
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
            <UserCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="text-xl font-bold mt-1 text-emerald-700 dark:text-emerald-400">{stats.activos}</p>
          <p className="text-[10px] text-muted-foreground">En servicio</p>
        </button>

        <button
          type="button"
          onClick={() => setFiltroTipo(filtroTipo === "Particular" ? "Todos" : "Particular")}
          className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
            filtroTipo === "Particular"
              ? "bg-blue-500/10 border-blue-500 shadow-sm"
              : "bg-card hover:bg-muted/50"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-blue-700 dark:text-blue-400 uppercase tracking-wider">
              Particulares
            </span>
            <UserRound className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          </div>
          <p className="text-xl font-bold mt-1 text-blue-700 dark:text-blue-400">{stats.particulares}</p>
          <p className="text-[10px] text-muted-foreground">Personas físicas</p>
        </button>

        <button
          type="button"
          onClick={() => setFiltroTipo(filtroTipo === FLOTILLA_EMP ? "Todos" : FLOTILLA_EMP)}
          className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
            filtroTipo === FLOTILLA_EMP
              ? "bg-purple-500/10 border-purple-500 shadow-sm"
              : "bg-card hover:bg-muted/50"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-purple-700 dark:text-purple-400 uppercase tracking-wider">
              Flotillas / Emp.
            </span>
            <Car className="h-4 w-4 text-purple-600 dark:text-purple-400" />
          </div>
          <p className="text-xl font-bold mt-1 text-purple-700 dark:text-purple-400">{stats.flotillas}</p>
          <p className="text-[10px] text-muted-foreground">Múltiples unidades</p>
        </button>

        <button
          type="button"
          onClick={() => setFiltroDoc(filtroDoc === "ConVehiculos" ? "Todos" : "ConVehiculos")}
          className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
            filtroDoc === "ConVehiculos"
              ? "bg-amber-500/10 border-amber-500 shadow-sm"
              : "bg-card hover:bg-muted/50"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
              Con Autos
            </span>
            <Radio className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="text-xl font-bold mt-1 text-amber-700 dark:text-amber-400">{stats.conVehiculos}</p>
          <p className="text-[10px] text-muted-foreground">Con flota asignada</p>
        </button>

        <button
          type="button"
          onClick={() => setFiltroEstatus(filtroEstatus === "Inactivo" ? "Todos" : "Inactivo")}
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
            <UserX className="h-4 w-4 text-rose-600 dark:text-rose-400" />
          </div>
          <p className="text-xl font-bold mt-1 text-rose-700 dark:text-rose-400">{stats.inactivos}</p>
          <p className="text-[10px] text-muted-foreground">Bajas o pausados</p>
        </button>
      </div>

      <Card>
        <CardContent className="space-y-4 pt-6">
          {/* Barra de Filtros Inteligentes */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            {/* Buscador general */}
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                data-busqueda="" title="Atajo: tecla /" placeholder="Buscar por nombre, teléfono, RFC, CURP, empresa o dirección…"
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
                    <SelectItem value="Inactivo">Solo Inactivos</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Filtro 2: Tipo de Cliente */}
              <div className="w-full sm:w-auto">
                <Select value={filtroTipo} onValueChange={(v) => setFiltroTipo(v as FiltroTipo)}>
                  <SelectTrigger className="w-full sm:w-40 text-xs">
                    <SelectValue placeholder="Tipo de cliente" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Todos">Todos los tipos</SelectItem>
                    <SelectItem value="Particular">Particular</SelectItem>
                    {/* El cubo del recuadro «Flotillas / Emp.» también se puede elegir a mano: si no
                        estuviera aquí, pulsar el recuadro dejaría al desplegable mostrando su
                        marcador de posición, sin poder decir qué está filtrando (paso 65). */}
                    <SelectItem value={FLOTILLA_EMP}>{ETIQUETA_FLOTILLA_EMP}</SelectItem>
                    <SelectItem value="Flotillero">Flotillero</SelectItem>
                    <SelectItem value="Empresarial">Empresarial</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Filtro 3: Expediente / Documentación */}
              <div className="w-full sm:w-auto">
                <Select value={filtroDoc} onValueChange={(v) => setFiltroDoc(v as FiltroDocumentacion)}>
                  <SelectTrigger className="w-full sm:w-44 text-xs">
                    <SelectValue placeholder="Documentación" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Todos">Toda la documentación</SelectItem>
                    <SelectItem value="ConVehiculos">Con autos asignados</SelectItem>
                    <SelectItem value="SinVehiculos">Sin autos asignados</SelectItem>
                    <SelectItem value="ConINE">Con INE / Foto escaneada</SelectItem>
                    <SelectItem value="SinINE">Pendiente de INE</SelectItem>
                    <SelectItem value="Geolocalizado">Geolocalizado en mapa</SelectItem>
                    <SelectItem value="SinGeolocalizar">Sin geolocalizar</SelectItem>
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

          {/* Lo que se está filtrando, en todo el ancho (paso 57).

              Aquí vivían también los botones de «Agrupar» y «Compacto». Se quitaron a pedido de
              Rodrigo: en la práctica el renglón se veía cargado y esa fila debe servir para UNA
              cosa —decir qué filtros están puestos y poder soltarlos—, que es lo que se consulta
              todo el día. El espacio que ocupaban ahora es de los chips, que antes se apretaban
              contra la izquierda. */}
          <div className="mb-3">
            <ChipsFiltros
              chips={chipsActivos}
              mostrados={clientesFiltrados.length}
              total={clientes.length}
              onLimpiarTodo={limpiarFiltros}
              sustantivo="cliente"
            />
          </div>

          {/* Tabla de Clientes Enriquecida */}
          <div className="rounded-md border overflow-hidden">
            {/* móvil: Nombre|Estatus|Acciones */}
            <Table className="col-movil-2 col-movil-3 col-tableta-4 col-tableta-5">
              <TableHeader>
                <TableRow className="bg-muted/40">
                  {/* Cada cabecera ordena y filtra desde su propio menú (paso 56). Los contadores
                      se calculan por facetas: cuentan aplicando los DEMÁS filtros, no el propio. */}
                  <CabeceraTabla
                    titulo="Nombre / Padrón"
                    claveOrden="nombre"
                    ordenActivo={ordenClave ? { clave: ordenClave, direccion: ordenDir } : null}
                    onOrdenar={aplicarOrden}
                  />
                  <CabeceraTabla
                    titulo="Tipo"
                    claveOrden="tipo"
                    ordenActivo={ordenClave ? { clave: ordenClave, direccion: ordenDir } : null}
                    onOrdenar={aplicarOrden}
                    etiquetaFiltro="Mostrar solo"
                    valorFiltro={filtroTipo}
                    onFiltrar={(v) => setFiltroTipo(v as FiltroTipo)}
                    opcionesFiltro={[
                      { valor: "Todos", etiqueta: "Todos los tipos", cuantos: contar("tipo", () => true) },
                      { valor: FLOTILLA_EMP, etiqueta: ETIQUETA_FLOTILLA_EMP, cuantos: contar("tipo", esFlotillaOEmpresa) },
                      ...(Object.keys(TIPO_BADGE) as TipoCliente[]).map((t) => ({ valor: t, etiqueta: t, cuantos: contar("tipo", (c) => c.tipoCliente === t) })),
                    ]}
                  />
                  <TableHead>Contacto</TableHead>
                  <CabeceraTabla
                    titulo="Flota Asignada"
                    claveOrden="flota"
                    ordenActivo={ordenClave ? { clave: ordenClave, direccion: ordenDir } : null}
                    onOrdenar={aplicarOrden}
                    etiquetaAsc="Menos unidades primero"
                    etiquetaDesc="Más unidades primero"
                    etiquetaFiltro="Mostrar solo"
                    valorFiltro={filtroDoc === "ConVehiculos" || filtroDoc === "SinVehiculos" ? filtroDoc : "Todos"}
                    onFiltrar={(v) => setFiltroDoc(v as FiltroDocumentacion)}
                    opcionesFiltro={[
                      { valor: "Todos", etiqueta: "Con y sin unidades", cuantos: contar("doc", () => true) },
                      { valor: "ConVehiculos", etiqueta: "Con unidades", cuantos: contar("doc", (c) => (vehiculosPorCliente.get(c.id)?.length ?? 0) > 0) },
                      { valor: "SinVehiculos", etiqueta: "Sin unidades", cuantos: contar("doc", (c) => (vehiculosPorCliente.get(c.id)?.length ?? 0) === 0) },
                    ]}
                  />
                  <TableHead>Dirección</TableHead>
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
                      { valor: "Todos", etiqueta: "Activos e inactivos", cuantos: contar("estatus", () => true) },
                      { valor: "Activo", etiqueta: "Solo activos", cuantos: contar("estatus", (c) => c.estatus === "Activo") },
                      { valor: "Inactivo", etiqueta: "Solo inactivos", cuantos: contar("estatus", (c) => c.estatus === "Inactivo") },
                    ]}
                  />
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              {/*
                MODO COMPACTO (paso 56). Va como una clase en el <tbody> y no celda por celda: la
                fila es alta por el CONTENIDO —avatar de 36 px y dos o tres renglones de texto—,
                así que apretar el padding solo quitaba 8 px. Aquí se encoge el avatar y se
                esconden los renglones secundarios (empresa, ID, correo, segunda línea de
                dirección), que es lo que de verdad hace que quepan al doble. Los datos siguen
                estando: se leen en el expediente, y basta un toque para volver a «Cómodo».
              */}
              <TableBody className={cn(esCompacto && "tabla-compacta")}>
                {cargando && (
                  <TableRow>
                    <TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                      <CargandoKotan tamano="sm" />
                    </TableCell>
                  </TableRow>
                )}
                {!cargando && clientesFiltrados.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground space-y-2">
                      <p className="font-medium">
                        {hayFiltrosActivos
                          ? "No se encontraron clientes con los filtros aplicados."
                          : "Aún no hay clientes registrados en el sistema."}
                      </p>
                      {hayFiltrosActivos && (
                        <Button variant="outline" size="sm" onClick={limpiarFiltros} className="text-xs">
                          Mostrar todos los clientes
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                )}
                {!cargando &&
                  pagClientes.visibles.map((cliente, indice) => {
                    const autos = vehiculosPorCliente.get(cliente.id) ?? [];
                    const tieneIne = clienteTieneFoto(cliente);
                    const avatarUrl = avatarInmediato(cliente);
                    const tieneGeo = Boolean(cliente.lat && cliente.lng);

                    // El encabezado de grupo se emite cuando cambia la clave respecto a la fila
                    // anterior. Como la lista ya viene ordenada por grupo, esto los deja
                    // contiguos sin tocar la paginación que ya existía.
                    const grupo = claveDeGrupo(cliente);
                    const grupoAnterior = indice > 0 ? claveDeGrupo(pagClientes.visibles[indice - 1]) : null;
                    const abreGrupo = agrupacion !== "ninguno" && grupo !== grupoAnterior;
                    const plegado = gruposPlegados.has(grupo);

                    return (
                      <Fragment key={cliente.id}>
                      {abreGrupo && (
                        <TableRow className="border-y bg-muted/60 hover:bg-muted/60" data-grupo={grupo}>
                          <TableCell colSpan={7} className="p-0">
                            <button
                              type="button"
                              onClick={() =>
                                setGruposPlegados((prev) => {
                                  const s = new Set(prev);
                                  if (s.has(grupo)) s.delete(grupo);
                                  else s.add(grupo);
                                  return s;
                                })
                              }
                              aria-expanded={!plegado}
                              aria-label={`${grupo}, ${conteoPorGrupo.get(grupo) ?? 0} clientes. ${plegado ? "Desplegar" : "Plegar"} el grupo`}
                              className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-xs font-bold uppercase tracking-wide text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                            >
                              <ChevronRight className={cn("h-4 w-4 shrink-0 transition-transform", !plegado && "rotate-90")} aria-hidden />
                              <span>{grupo}</span>
                              <span className="font-mono text-[11px] font-normal text-muted-foreground">
                                ({conteoPorGrupo.get(grupo) ?? 0})
                              </span>
                            </button>
                          </TableCell>
                        </TableRow>
                      )}
                      {!plegado && (
                      <TableRow key={cliente.id} className="hover:bg-muted/30">
                        {/* Columna Nombre y Avatar */}
                        <TableCell>
                          <button
                            type="button"
                            onClick={() => abrirDetalle(cliente)}
                            title="Ver expediente completo del cliente"
                            className="-m-1 flex cursor-pointer items-center gap-3 rounded-md p-1 text-left transition-colors hover:bg-accent"
                          >
                            <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-full border bg-muted">
                              {avatarUrl ? (
                                <img
                                  src={avatarUrl}
                                  alt={cliente.nombreCompleto}
                                  loading="lazy"
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                                  <UserRound className="h-4 w-4" />
                                </div>
                              )}
                              {tieneIne && (
                                <span
                                  className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-500 border-2 border-background"
                                  title="INE registrada"
                                />
                              )}
                            </div>
                            <div>
                              <div className="font-semibold text-sm text-foreground flex items-center gap-1.5">
                                <span>{cliente.nombreCompleto}</span>
                              </div>
                              <div className="fila-secundaria text-xs text-muted-foreground flex items-center gap-2">
                                {cliente.empresaRazonSocial ? (
                                  <span className="font-medium text-primary">{cliente.empresaRazonSocial}</span>
                                ) : (
                                  <span>ID: {cliente.id.slice(0, 6)}…</span>
                                )}
                                {cliente.curp && (
                                  <span className="font-mono text-[10px] bg-muted px-1 rounded">
                                    {cliente.curp.slice(0, 10)}
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>
                        </TableCell>

                        {/* Columna Tipo */}
                        <TableCell>
                          <Badge variant="secondary" className="text-[11px]">
                            {TIPO_BADGE[cliente.tipoCliente]}
                          </Badge>
                        </TableCell>

                        {/* Columna Contacto */}
                        <TableCell className="text-xs">
                          <div className="flex items-center gap-1.5 font-medium text-foreground">
                            <Phone className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                            <span>{cliente.telefono}</span>
                          </div>
                          {cliente.correo && (
                            <div className="fila-secundaria flex items-center gap-1.5 text-muted-foreground truncate max-w-[180px] mt-0.5">
                              <Mail className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">{cliente.correo}</span>
                            </div>
                          )}
                        </TableCell>

                        {/* Columna Flota Asignada */}
                        <TableCell className="text-xs">
                          {autos.length > 0 ? (
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5 font-semibold text-foreground">
                                <Car className="h-3.5 w-3.5 text-primary shrink-0" />
                                <span>{autos.length} unidad(es)</span>
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {autos.slice(0, 2).map((a) => (
                                  <span key={a.id} className="font-mono text-[10px] bg-muted px-1 rounded border">
                                    {a.placas}
                                  </span>
                                ))}
                                {autos.length > 2 && (
                                  <span className="text-[10px] text-muted-foreground font-semibold">
                                    +{autos.length - 2}
                                  </span>
                                )}
                              </div>
                            </div>
                          ) : (
                            <span className="text-muted-foreground italic text-xs">Sin unidades</span>
                          )}
                        </TableCell>

                        {/* Columna Dirección */}
                        <TableCell className="max-w-[200px] text-xs text-muted-foreground">
                          {cliente.direccion ? (
                            <div className="flex items-start gap-1.5">
                              <MapPin
                                className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                                  tieneGeo ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"
                                }`}
                              />
                              <span className="line-clamp-2">{cliente.direccion}</span>
                            </div>
                          ) : (
                            <span className="italic">—</span>
                          )}
                        </TableCell>

                        {/* Columna Estatus */}
                        <TableCell>
                          <button
                            type="button"
                            onClick={() => pedirToggleEstatus(cliente)}
                            disabled={cambiandoEstatus}
                            className="cursor-pointer"
                            title="Haz clic para cambiar estatus"
                          >
                            <BadgeEstatus
                              texto={cliente.estatus}
                              tono={cliente.estatus === "Activo" ? "activo" : "inactivo"}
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
                              onClick={() => abrirDetalle(cliente)}
                              title="Ver expediente del cliente"
                            >
                              <FolderOpen className="h-4 w-4" />
                              <span className="sr-only sm:not-sr-only">Expediente</span>
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => abrirEditar(cliente)}
                              title="Editar cliente"
                              className="h-8 w-8"
                            >
                              <Pencil className="h-4 w-4" />
                              <span className="sr-only">Editar</span>
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => setClienteParaEliminar(cliente)}
                              title="Eliminar cliente"
                              className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                            >
                              <Trash2 className="h-4 w-4" />
                              <span className="sr-only">Eliminar</span>
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                      )}
                      </Fragment>
                    );
                  })}
                <FilaMostrarMas columnas={7} paginacion={pagClientes} que="clientes" />
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <ClientFormDialog
        open={dialogAbierto}
        onOpenChange={cerrarFormulario}
        cliente={clienteEditando}
        onCreado={(id) => {
          // El formulario ya se cerró solo: aquí solo se abre el expediente del cliente nuevo.
          setRecienCreadoId(id);
          expediente.abrir({ id });
        }}
        onVerCliente={(c) => {
          // Encima del formulario, que se queda abierto con todo lo capturado.
          setDetalleSobreFormulario(true);
          expediente.abrir(c);
        }}
      />
      <ClientDetailDialog
        cliente={clienteViendoDetalle}
        open={!!clienteViendoDetalle}
        porEncima={detalleSobreFormulario}
        recienCreado={!!recienCreadoId && clienteViendoDetalle?.id === recienCreadoId}
        onRegistrarOtro={() => {
          expediente.cerrar();
          setRecienCreadoId(null);
          abrirNuevo();
        }}
        onOpenChange={(open) => {
          if (open) return;
          expediente.cerrar();
          // La barra del alta es de una sola vez: si vuelve a abrirse el expediente, ya no aparece.
          setRecienCreadoId(null);
          setDetalleSobreFormulario(false);
        }}
        onEditar={(cliente) => {
          // Si el expediente se abrió ENCIMA de un alta en curso, editar a otra persona
          // reemplazaría lo que se está capturando. Se cierra el expediente y se avisa.
          if (detalleSobreFormulario) {
            expediente.cerrar();
            setDetalleSobreFormulario(false);
            toast.info("Termina o cancela el alta que tienes abierta antes de editar a otro cliente.");
            return;
          }
          expediente.cerrar();
          abrirEditar(cliente, true);
        }}
        onEliminar={(cliente) => {
          expediente.cerrar();
          setClienteParaEliminar(cliente);
        }}
        onRegistrarPago={(cliente) => {
          // Se abre el registro de pago en Finanzas ya con el cliente puesto, en vez de obligar a
          // cambiar de módulo y buscarlo otra vez en una lista sin buscador.
          expediente.cerrar();
          navigate(`/finanzas?nuevoPago=${encodeURIComponent(cliente.id)}`);
        }}
        onVerVehiculo={(vehiculo) => {
          // Solo desde el botón «Expediente completo» del panel: tocar la fila ya NO sale de aquí.
          expediente.cerrar();
          navigate(`/vehiculos?expediente=${encodeURIComponent(vehiculo.id)}`);
        }}
        onEditarVehiculo={(vehiculo) => {
          // El expediente NO se cierra (paso 61): el formulario se apila encima y al cerrarlo
          // sigues exactamente donde estabas, con el panel de la unidad abierto. Antes se cerraba
          // y al terminar de editar te quedabas en la lista, sin rastro de dónde ibas.
          setVehiculoEditando(vehiculo);
        }}
      />

      {/* Editar una unidad sin salir de Clientes (paso 55). Solo necesita la lista de clientes,
          que esta pantalla ya tiene suscrita — de ahí que salga barato montarlo aquí. */}
      <VehicleFormDialog
        open={!!vehiculoEditando}
        onOpenChange={(abierto) => !abierto && setVehiculoEditando(null)}
        vehiculo={vehiculoEditando}
        clientes={clientes}
        porEncima
      />

      {/* Diálogo de confirmación para eliminar cliente */}
      <Dialog
        open={!!clienteParaEliminar}
        onOpenChange={(open) => {
          if (!open && !eliminando) setClienteParaEliminar(null);
        }}
      >
        <DialogContent className="max-w-md">
          {clienteParaEliminar && (() => {
            const autos = vehiculosPorCliente.get(clienteParaEliminar.id) ?? [];
            const tieneAutos = autos.length > 0;

            return (
              <>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2 text-destructive">
                    <Trash2 className="h-5 w-5" />
                    <span>Eliminar Cliente</span>
                  </DialogTitle>
                  <DialogDescription className="text-left pt-2 space-y-3">
                    <span className="block text-sm text-foreground">
                      ¿Estás seguro de que deseas eliminar permanentemente a{" "}
                      <span className="font-semibold text-foreground">{clienteParaEliminar.nombreCompleto}</span>?
                    </span>

                    {tieneAutos ? (
                      <span className="block rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs space-y-1.5 text-amber-900 dark:text-amber-200">
                        <span className="flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400">
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                          <span>No es posible eliminar: Tiene {autos.length} vehículo(s) asignado(s)</span>
                        </span>
                        <span className="block text-muted-foreground">
                          Placas:{" "}
                          <span className="font-mono font-medium text-foreground">
                            {autos.map((a) => a.placas).join(", ")}
                          </span>
                        </span>
                        <span className="block text-[11px] text-muted-foreground">
                          Para eliminar este cliente, primero debes desvincular o eliminar sus vehículos desde el módulo de Vehículos.
                        </span>
                      </span>
                    ) : (
                      <span className="block rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-xs text-muted-foreground">
                        Esta acción eliminará de forma definitiva al cliente de la base de datos de KOTAN. Esta acción no se puede deshacer.
                      </span>
                    )}
                  </DialogDescription>
                </DialogHeader>

                <DialogFooter className="gap-2 sm:gap-0 pt-2">
                  <Button
                    variant="outline"
                    onClick={() => setClienteParaEliminar(null)}
                    disabled={eliminando}
                  >
                    {tieneAutos ? "Entendido" : "Cancelar"}
                  </Button>

                  {!tieneAutos && (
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
        open={!!clienteParaDesactivar}
        onOpenChange={(abierto) => !abierto && setClienteParaDesactivar(null)}
        titulo="Desactivar cliente"
        descripcion={
          <>
            <span className="font-semibold">{clienteParaDesactivar?.nombreCompleto}</span> dejará de aparecer en los
            listados de clientes activos.
          </>
        }
        aviso="No se borra nada y sus vehículos, pagos y evidencias se conservan. Se puede reactivar en cualquier momento desde este mismo botón."
        textoConfirmar="Sí, desactivar"
        cargando={cambiandoEstatus}
        onConfirmar={() => clienteParaDesactivar && void toggleEstatus(clienteParaDesactivar)}
      />
    </PageContainer>
  );
}
