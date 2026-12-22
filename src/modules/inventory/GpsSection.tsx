import { Search, X } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";

import type { DireccionOrden } from "@/components/common/CabeceraTabla";
import { CargandoKotan } from "@/components/common/CargandoKotan";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useMarcarReporte } from "@/hooks/useMarcarReporte";
import { useFiltroEnUrl } from "@/hooks/useUrlEstado";
import { cn } from "@/lib/utils";
import { GpsFormDialog } from "@/modules/inventory/GpsFormDialog";
import { GpsHistoryDialog } from "@/modules/inventory/GpsHistoryDialog";
import { GpsStatusDialog } from "@/modules/inventory/GpsStatusDialog";
import type { AccionesDeGps } from "@/modules/inventory/lista-gps/AccionesGps";
import { EliminarGpsDialog } from "@/modules/inventory/lista-gps/EliminarGpsDialog";
import { coincideGps, FILTROS_GPS, filtroDeUrl, grupoDe, type FiltroGps } from "@/modules/inventory/lista-gps/filtrosGps";
import { ListaGps } from "@/modules/inventory/lista-gps/ListaGps";
import type { EstadoFormularioGps, InventarioGps } from "@/modules/inventory/useInventarioGps";
import type { DispositivoGps } from "@/types";

/** Por qué columna se puede ordenar. Un enlace viejo con otra (`orden=fecha`) se ignora. */
const COLUMNAS: Record<string, (gps: DispositivoGps) => string> = {
  imei: (gps) => gps.imei,
  modelo: (gps) => gps.marcaModelo ?? "",
  estatus: (gps) => gps.estatus,
};

interface GpsSectionProps {
  datos: InventarioGps;
  formulario: EstadoFormularioGps;
  onFormulario: (estado: EstadoFormularioGps) => void;
  /** Qué ofrecer cuando el inventario está vacío. */
  accionesSinEquipos: ReactNode;
}

/** La pestaña GPS del inventario: un buscador, tres filtros con su cuenta y la lista. */
export function GpsSection({ datos, formulario, onFormulario, accionesSinEquipos }: GpsSectionProps) {
  const { dispositivos, cargando, vehiculosPorId, usuariosPorId, nombreClientePorId } = datos;

  // En la URL (paso 58): no se pierden al cambiar de pestaña o recargar, y se pueden compartir.
  const [busqueda, setBusqueda] = useFiltroEnUrl<string>("q", "");
  const [filtroUrl, setFiltro] = useFiltroEnUrl<string>("estatus", "Todos");
  const [ordenClave, setOrdenClave] = useFiltroEnUrl<string>("orden", "");
  const [ordenDir, setOrdenDir] = useFiltroEnUrl<DireccionOrden>("dir", "asc");
  const filtro = filtroDeUrl(filtroUrl);
  const orden = ordenClave in COLUMNAS ? { clave: ordenClave, direccion: ordenDir } : null;

  const [gpsParaEstatus, setGpsParaEstatus] = useState<DispositivoGps | null>(null);
  const [gpsParaHistorial, setGpsParaHistorial] = useState<DispositivoGps | null>(null);
  const [gpsParaEliminar, setGpsParaEliminar] = useState<DispositivoGps | null>(null);
  const { marcandoId, marcarReporte } = useMarcarReporte();

  const encontrados = useMemo(
    () =>
      dispositivos.filter((gps) => {
        const vehiculo = gps.vehiculoId ? vehiculosPorId.get(gps.vehiculoId) : undefined;
        return coincideGps(gps, busqueda, {
          placas: vehiculo?.placas,
          cliente: vehiculo && nombreClientePorId.get(vehiculo.clienteId),
          tecnico: gps.tecnicoResponsableId ? usuariosPorId.get(gps.tecnicoResponsableId)?.nombre : undefined,
        });
      }),
    [dispositivos, busqueda, vehiculosPorId, usuariosPorId, nombreClientePorId],
  );

  /** Las cuentas siguen a la búsqueda: dicen en qué filtro está lo que se busca. */
  const cuentas = useMemo(() => {
    const c: Record<FiltroGps, number> = { Todos: encontrados.length, EN_STOCK: 0, INSTALADO: 0, REP_BAJA: 0 };
    for (const gps of encontrados) c[grupoDe(gps.estatus)]++;
    return c;
  }, [encontrados]);

  const lista = useMemo(() => {
    const filtrados = filtro === "Todos" ? encontrados : encontrados.filter((gps) => grupoDe(gps.estatus) === filtro);
    const columna = COLUMNAS[ordenClave];
    if (!columna) return filtrados;
    const signo = ordenDir === "asc" ? 1 : -1;
    return [...filtrados].sort((a, b) => columna(a).localeCompare(columna(b), "es") * signo || a.imei.localeCompare(b.imei, "es"));
  }, [encontrados, filtro, ordenClave, ordenDir]);

  function ordenar(clave: string, direccion: DireccionOrden) {
    // Elegir otra vez el mismo orden lo quita.
    if (orden?.clave === clave && orden.direccion === direccion) return setOrdenClave("");
    setOrdenClave(clave);
    setOrdenDir(direccion);
  }

  const acciones: AccionesDeGps = {
    onHistorial: setGpsParaHistorial,
    onEditar: (gps) => onFormulario({ abierto: true, gps }),
    onEstatus: setGpsParaEstatus,
    onReporto: (gps) => void marcarReporte(gps),
    onEliminar: setGpsParaEliminar,
    marcandoId,
  };

  return (
    <>
      <div className="space-y-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            data-busqueda=""
            title="Atajo: tecla /"
            aria-label="Buscar un GPS por IMEI, placas o cliente"
            placeholder="IMEI, placas o cliente"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            className="h-11 bg-card pl-9 pr-11 lg:h-10"
            autoComplete="off"
            spellCheck={false}
          />
          {busqueda && (
            <Button type="button" variant="ghost" size="icon" onClick={() => setBusqueda("")} aria-label="Borrar la búsqueda" className="absolute right-0 top-0 h-11 w-11 lg:h-10 lg:w-10">
              <X />
            </Button>
          )}
        </div>
        <div role="group" aria-label="Filtrar por estatus" className="flex flex-wrap gap-2">
          {FILTROS_GPS.map(({ valor, etiqueta }) => (
            <button
              key={valor}
              type="button"
              data-filtro={valor}
              aria-pressed={filtro === valor}
              onClick={() => setFiltro(valor)}
              className={cn(
                "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:min-h-8",
                filtro === valor ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-accent",
              )}
            >
              {etiqueta}
              <b className="tabular-nums">{cargando ? "…" : cuentas[valor]}</b>
            </button>
          ))}
        </div>
        <p className="sr-only" aria-live="polite">
          {!cargando && `${lista.length} equipos en la lista`}
        </p>
      </div>

      {lista.length > 0 ? (
        <ListaGps equipos={lista} datos={datos} acciones={acciones} orden={orden} onOrdenar={ordenar} />
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-xl border bg-card px-4 py-12 text-center text-sm text-muted-foreground">
          {cargando ? (
            <>
              <CargandoKotan />
              Cargando inventario de GPS…
            </>
          ) : dispositivos.length === 0 ? (
            <>
              Aún no hay GPS registrados en el inventario.
              {accionesSinEquipos}
            </>
          ) : encontrados.length > 0 ? (
            <>
              No hay equipos en este filtro, pero sí en los demás.
              <Button size="sm" variant="outline" className="h-11 lg:h-8" onClick={() => setFiltro("Todos")}>
                Ver {encontrados.length === 1 ? "el que hay" : `los ${encontrados.length}`}
              </Button>
            </>
          ) : (
            <>
              Ningún GPS coincide con «{busqueda.trim()}».
              <Button size="sm" variant="outline" className="h-11 lg:h-8" onClick={() => setBusqueda("")}>
                Borrar la búsqueda
              </Button>
            </>
          )}
        </div>
      )}

      <GpsFormDialog open={formulario.abierto} onOpenChange={(abierto) => onFormulario({ ...formulario, abierto })} gps={formulario.gps} />
      <GpsStatusDialog open={!!gpsParaEstatus} onOpenChange={(abierto) => !abierto && setGpsParaEstatus(null)} gps={gpsParaEstatus} />
      <GpsHistoryDialog gps={gpsParaHistorial} datos={datos} onCerrar={() => setGpsParaHistorial(null)} />
      <EliminarGpsDialog
        gps={gpsParaEliminar}
        placas={gpsParaEliminar?.vehiculoId ? vehiculosPorId.get(gpsParaEliminar.vehiculoId)?.placas : undefined}
        onCerrar={() => setGpsParaEliminar(null)}
      />
    </>
  );
}
