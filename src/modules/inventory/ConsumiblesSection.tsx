import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, ClipboardCheck, History, Package, Pencil, Plus, LayoutGrid, List, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { CargandoKotan } from "@/components/common/CargandoKotan";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { FilaMostrarMas } from "@/components/common/FilaMostrarMas";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useBarcodeScanner } from "@/hooks/useBarcodeScanner";
import { usePaginacion } from "@/hooks/usePaginacion";
import { desactivarArticulo, eliminarArticulo, subscribeArticulos } from "@/services/articuloService";
import { incluyeTexto, normalizarTexto } from "@/utils/format";
import { esFaltaDePermisos, mensajeErrorFirestore } from "@/utils/erroresFirestore";
import {
  CATEGORIAS_ARTICULO,
  CATEGORIA_ARTICULO_LABELS,
  UNIDAD_ARTICULO_LABELS,
  type Articulo,
  type CategoriaArticulo,
  type TipoMovimiento,
} from "@/types";
import { TarjetaArticulo } from "./TarjetaArticulo";
import { ArticuloEncontradoDialog } from "./ArticuloEncontradoDialog";
import { ArticuloFormDialog } from "./ArticuloFormDialog";
import { MovimientoDialog } from "./MovimientoDialog";
import { MovimientosDialog } from "./MovimientosDialog";

/**
 * Consumibles: cable, arneses, relés, antenas.
 *
 * A diferencia de los rastreadores, aquí NO hay una pieza por documento: hay un artículo con una
 * existencia, y esa existencia solo se mueve por el libro de movimientos (ver `articuloService`).
 * Por eso la tabla no tiene «estatus» sino cantidad, y las acciones son entrada / salida / conteo.
 */
export function ConsumiblesSection() {
  const [articulos, setArticulos] = useState<Articulo[]>([]);
  const [cargando, setCargando] = useState(true);
  /** Si la carga falló hay que DECIRLO. Antes se pintaba el estado vacío, que afirmaba que no
   *  había artículos y ofrecía crear el primero — una acción que también iba a fallar. */
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [esPermisos, setEsPermisos] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const [categoria, setCategoria] = useState<CategoriaArticulo | "TODAS">("TODAS");
  const [soloBajos, setSoloBajos] = useState(false);
  /** La rejilla es la vista por omisión: en el almacén se busca por foto, no por renglón. */
  const [vista, setVista] = useState<"tarjetas" | "lista">("tarjetas");

  const [formOpen, setFormOpen] = useState(false);
  const [editando, setEditando] = useState<Articulo | null>(null);
  const [movimiento, setMovimiento] = useState<{ articulo: Articulo; tipo: TipoMovimiento } | null>(null);
  const [historialDe, setHistorialDe] = useState<Articulo | null>(null);
  const [encontrado, setEncontrado] = useState<Articulo | null>(null);
  /** Código leído por la pistola que NO estaba dado de alta: se pasa al alta ya escrito. */
  const [codigoNuevo, setCodigoNuevo] = useState("");
  const [aEliminar, setAEliminar] = useState<Articulo | null>(null);
  const [eliminando, setEliminando] = useState(false);

  const busquedaRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const cancelar = subscribeArticulos(
      (lista) => {
        setArticulos(lista);
        setErrorCarga(null);
        setEsPermisos(false);
        setCargando(false);
      },
      (error) => {
        console.error(error);
        setErrorCarga(mensajeErrorFirestore(error, "cargar el catálogo de consumibles"));
        setEsPermisos(esFaltaDePermisos(error));
        setCargando(false);
      },
    );
    return cancelar;
  }, []);

  /**
   * La pistola escáner: dispara sobre la caja y el artículo aparece. Si el código corresponde a uno
   * que ya está dado de alta se abre su salida directo —que es el 90 % de los casos en el almacén—;
   * si no lo conoce, deja el código en la búsqueda para darlo de alta.
   */
  useBarcodeScanner({
    enabled: !formOpen && !movimiento && !historialDe && !aEliminar && !encontrado,
    onScan: (codigo) => {
      const limpio = codigo.trim();
      const yaEsta = articulos.find((a) => a.codigo && normalizarTexto(a.codigo) === normalizarTexto(limpio));
      if (yaEsta) {
        // Ficha primero: muchas veces se dispara solo para consultar cuánto queda.
        setEncontrado(yaEsta);
        return;
      }
      // Y si no lo conoce, se abre el alta con el código ya puesto: un disparo, y solo falta el nombre.
      setCodigoNuevo(limpio);
      setEditando(null);
      setFormOpen(true);
      toast.info("Ese código no estaba dado de alta. Se abrió el alta con el código ya capturado.");
    },
  });

  const filtrados = useMemo(() => {
    const q = normalizarTexto(busqueda);
    return articulos.filter((a) => {
      if (!a.activo) return false;
      if (categoria !== "TODAS" && a.categoria !== categoria) return false;
      if (soloBajos && !(a.minimo > 0 && a.existencia <= a.minimo)) return false;
      if (!q) return true;
      return incluyeTexto(a.nombre, q) || incluyeTexto(a.codigo, q) || incluyeTexto(a.ubicacion, q);
    });
  }, [articulos, busqueda, categoria, soloBajos]);

  const paginacion = usePaginacion(filtrados);

  const activos = useMemo(() => articulos.filter((a) => a.activo), [articulos]);
  const bajos = useMemo(() => activos.filter((a) => a.minimo > 0 && a.existencia <= a.minimo), [activos]);
  const agotados = useMemo(() => activos.filter((a) => a.existencia === 0), [activos]);

  /**
   * Un artículo que ya tuvo movimientos NO se puede borrar: su historial es parte del libro de
   * inventario. En ese caso se da de baja, que lo saca de la lista y conserva la bitácora. El
   * diálogo anuncia los dos desenlaces antes de confirmar, y el aviso final dice cuál ocurrió.
   */
  async function confirmarEliminar() {
    if (!aEliminar) return;
    setEliminando(true);
    try {
      await eliminarArticulo(aEliminar.id);
      toast.success("Artículo eliminado. Nunca tuvo movimientos, así que no quedó historial pendiente.");
      setAEliminar(null);
    } catch {
      try {
        await desactivarArticulo(aEliminar.id, false);
        toast.success("El artículo ya tenía movimientos, así que se dio de baja: sale de la lista y su historial se conserva.");
        setAEliminar(null);
      } catch (error) {
        console.error(error);
        toast.error(mensajeErrorFirestore(error, "dar de baja el artículo"));
      }
    } finally {
      setEliminando(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="border p-3 shadow-sm">
          <div className="flex items-start justify-between">
            <p className="text-xs font-medium text-muted-foreground">Artículos</p>
            <Package className="h-4 w-4 text-muted-foreground" />
          </div>
          <p className="mt-1 text-2xl font-bold">{activos.length}</p>
          <p className="text-[11px] text-muted-foreground">En catálogo</p>
        </Card>
        <Card className="border-amber-500/20 bg-amber-500/5 p-3 shadow-sm">
          <div className="flex items-start justify-between">
            <p className="text-xs font-medium text-amber-700 dark:text-amber-400">Bajo mínimo</p>
            <AlertTriangle className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-1 text-2xl font-bold text-amber-700 dark:text-amber-400">{bajos.length}</p>
          <p className="text-[11px] text-amber-700/80 dark:text-amber-400/80">Hay que resurtir</p>
        </Card>
        <Card className="border-destructive/20 bg-destructive/5 p-3 shadow-sm">
          <div className="flex items-start justify-between">
            <p className="text-xs font-medium text-destructive">Agotados</p>
            <AlertTriangle className="h-4 w-4 text-destructive" />
          </div>
          <p className="mt-1 text-2xl font-bold text-destructive">{agotados.length}</p>
          <p className="text-[11px] text-destructive/80">Sin existencia</p>
        </Card>
        <Card className="border p-3 shadow-sm">
          <div className="flex items-start justify-between">
            <p className="text-xs font-medium text-muted-foreground">Piezas totales</p>
            <ClipboardCheck className="h-4 w-4 text-muted-foreground" />
          </div>
          <p className="mt-1 text-2xl font-bold">{activos.reduce((s, a) => s + a.existencia, 0)}</p>
          <p className="text-[11px] text-muted-foreground">Sumando todo</p>
        </Card>
      </div>

      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                ref={busquedaRef}
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                data-busqueda="" title="Atajo: tecla /" placeholder="Buscar por nombre, código o ubicación… o dispara la pistola"
                className="pl-9"
                autoComplete="off"
              />
            </div>
            <Select value={categoria} onValueChange={(v) => setCategoria(v as CategoriaArticulo | "TODAS")}>
              <SelectTrigger className="sm:w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="TODAS">Todas las categorías</SelectItem>
                {CATEGORIAS_ARTICULO.map((c) => (
                  <SelectItem key={c} value={c}>
                    {CATEGORIA_ARTICULO_LABELS[c]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant={soloBajos ? "default" : "outline"}
              onClick={() => setSoloBajos((v) => !v)}
              className="shrink-0 gap-2"
              aria-pressed={soloBajos}
            >
              <AlertTriangle className="h-4 w-4" />
              Bajo mínimo
            </Button>
            <Button
              type="button"
              onClick={() => {
                setEditando(null);
                setFormOpen(true);
              }}
              className="shrink-0 gap-1.5"
            >
              <Plus className="h-4 w-4" />
              Nuevo artículo
            </Button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">{filtrados.length} artículo(s) con los filtros actuales.</p>
            {/* Que se vea que aquí la pistola sirve sin tener que enfocar nada: `useBarcodeScanner`
                escucha el teclado de toda la pantalla, no un campo en particular. */}
            <div className="flex items-center gap-2">
              <div className="flex items-center rounded-lg border bg-muted/40 p-0.5" role="group" aria-label="Forma de ver el catálogo">
                {([["tarjetas", LayoutGrid, "Ver como tarjetas con foto"], ["lista", List, "Ver como lista"]] as const).map(
                  ([modo, Icono, titulo]) => (
                    <button
                      key={modo}
                      type="button"
                      onClick={() => setVista(modo)}
                      aria-pressed={vista === modo}
                      title={titulo}
                      aria-label={titulo}
                      className={`flex h-7 w-8 items-center justify-center rounded-md transition-colors ${
                        vista === modo ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <Icono className="h-4 w-4" />
                    </button>
                  ),
                )}
              </div>
            <span className="flex items-center gap-2 rounded-full border bg-muted/40 px-3 py-1 text-[11px] text-muted-foreground">
              <span className="flex h-2 w-2 rounded-full bg-success" />
              <span className="font-medium text-foreground">Pistola activa</span>
              <span className="hidden sm:inline">— dispara sobre la caja sin hacer clic en ningún lado</span>
            </span>
            </div>
          </div>

          {vista === "tarjetas" && !cargando && !errorCarga && filtrados.length > 0 && (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {paginacion.visibles.map((a) => (
                  <TarjetaArticulo
                    key={a.id}
                    articulo={a}
                    onAbrir={() => setEncontrado(a)}
                    onEntrada={() => setMovimiento({ articulo: a, tipo: "ENTRADA" })}
                    onSalida={() => setMovimiento({ articulo: a, tipo: "SALIDA" })}
                  />
                ))}
              </div>
              {paginacion.hayMas && (
                <div className="flex justify-center">
                  <Button type="button" variant="outline" onClick={paginacion.mostrarMas} className="gap-2">
                    Mostrar más artículos
                  </Button>
                </div>
              )}
            </>
          )}

          {/* La tabla se sigue usando para el estado de carga, el de error y el vacío: son mensajes
              que valen igual en las dos vistas y no tiene sentido escribirlos dos veces. */}
          {(vista === "lista" || cargando || errorCarga || filtrados.length === 0) && (
          <div className="tabla-desplazable overflow-x-auto rounded-lg border">
            <Table className="col-movil-3 col-movil-5 col-tableta-5">
              <TableHeader>
                <TableRow>
                  <TableHead>Artículo</TableHead>
                  <TableHead>Existencia</TableHead>
                  <TableHead>Categoría</TableHead>
                  <TableHead>Ubicación</TableHead>
                  <TableHead>Código</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {cargando ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">
                      <CargandoKotan />
                    </TableCell>
                  </TableRow>
                ) : errorCarga ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-10">
                      <div className="mx-auto flex max-w-xl flex-col items-center gap-3 text-center">
                        <AlertTriangle className="h-7 w-7 text-destructive" />
                        <p className="text-sm font-semibold text-destructive">{errorCarga}</p>
                        {esPermisos && (
                          <div className="w-full rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-left text-xs text-amber-800 dark:text-amber-300">
                            <p className="font-semibold">Qué falta, exactamente</p>
                            <p className="mt-1">
                              Las colecciones <span className="font-mono">articulos</span> y{" "}
                              <span className="font-mono">movimientos_inventario</span> son nuevas. Firestore niega por
                              omisión todo lo que no tenga regla, y las reglas de estas dos ya están escritas en{" "}
                              <span className="font-mono">firestore.rules</span> pero todavía no se publican. Mientras no
                              se publiquen, esta pestaña no puede leer ni escribir nada.
                            </p>
                          </div>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ) : filtrados.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">
                      {activos.length === 0 ? (
                        <div className="space-y-3">
                          <p>Todavía no hay consumibles dados de alta.</p>
                          <Button
                            size="sm"
                            onClick={() => {
                              setEditando(null);
                              setFormOpen(true);
                            }}
                          >
                            <Plus className="mr-1 h-4 w-4" />
                            Dar de alta el primero
                          </Button>
                        </div>
                      ) : (
                        "No hay artículos con los filtros actuales."
                      )}
                    </TableCell>
                  </TableRow>
                ) : (
                  paginacion.visibles.map((a) => {
                    const bajo = a.minimo > 0 && a.existencia <= a.minimo;
                    return (
                      <TableRow key={a.id} className="hover:bg-muted/30">
                        <TableCell>
                          <p className="text-sm font-semibold">{a.nombre}</p>
                          {a.costoUnitario != null && (
                            <p className="text-[11px] text-muted-foreground">Costo: ${a.costoUnitario}</p>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <span className={`text-base font-bold ${a.existencia === 0 ? "text-destructive" : bajo ? "text-amber-600" : ""}`}>
                              {a.existencia}
                            </span>
                            <span className="text-[11px] text-muted-foreground">{UNIDAD_ARTICULO_LABELS[a.unidad].toLowerCase()}(s)</span>
                            {bajo && (
                              <Badge variant="outline" className="h-4 border-amber-500/40 px-1 py-0 text-[10px] text-amber-700 dark:text-amber-400">
                                bajo
                              </Badge>
                            )}
                          </div>
                          {a.minimo > 0 && <p className="text-[11px] text-muted-foreground">Mínimo: {a.minimo}</p>}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">{CATEGORIA_ARTICULO_LABELS[a.categoria]}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">{a.ubicacion || "—"}</TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">{a.codigo || "—"}</TableCell>
                        <TableCell>
                          <div className="flex items-center justify-end gap-0.5">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="area-tactil h-8 w-8 text-emerald-600"
                              title="Registrar entrada"
                              aria-label={`Registrar entrada de ${a.nombre}`}
                              onClick={() => setMovimiento({ articulo: a, tipo: "ENTRADA" })}
                            >
                              <ArrowDownToLine className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="area-tactil h-8 w-8 text-blue-600"
                              title="Registrar salida"
                              aria-label={`Registrar salida de ${a.nombre}`}
                              onClick={() => setMovimiento({ articulo: a, tipo: "SALIDA" })}
                            >
                              <ArrowUpFromLine className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="area-tactil h-8 w-8"
                              title="Ajustar por conteo"
                              aria-label={`Ajustar por conteo ${a.nombre}`}
                              onClick={() => setMovimiento({ articulo: a, tipo: "AJUSTE" })}
                            >
                              <ClipboardCheck className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="area-tactil h-8 w-8"
                              title="Ver movimientos"
                              aria-label={`Ver movimientos de ${a.nombre}`}
                              onClick={() => setHistorialDe(a)}
                            >
                              <History className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="area-tactil h-8 w-8"
                              title="Editar"
                              aria-label={`Editar ${a.nombre}`}
                              onClick={() => {
                                setEditando(a);
                                setFormOpen(true);
                              }}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="area-tactil h-8 w-8 text-destructive"
                              title="Eliminar o dar de baja"
                              aria-label={`Eliminar ${a.nombre}`}
                              onClick={() => setAEliminar(a)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
                <FilaMostrarMas columnas={6} paginacion={paginacion} que="artículos" />
              </TableBody>
            </Table>
          </div>
          )}
        </CardContent>
      </Card>

      <ArticuloFormDialog
        open={formOpen}
        onOpenChange={(v) => {
          setFormOpen(v);
          if (!v) setCodigoNuevo("");
        }}
        articulo={editando}
        codigoInicial={codigoNuevo || undefined}
      />
      <ArticuloEncontradoDialog
        open={!!encontrado}
        onOpenChange={(v) => !v && setEncontrado(null)}
        articulo={encontrado}
        onMovimiento={(tipo) => {
          if (!encontrado) return;
          setMovimiento({ articulo: encontrado, tipo });
          setEncontrado(null);
        }}
        onVerHistorial={() => {
          setHistorialDe(encontrado);
          setEncontrado(null);
        }}
      />
      <MovimientoDialog
        open={!!movimiento}
        onOpenChange={(v) => !v && setMovimiento(null)}
        articulo={movimiento?.articulo ?? null}
        tipo={movimiento?.tipo ?? "ENTRADA"}
      />
      <MovimientosDialog open={!!historialDe} onOpenChange={(v) => !v && setHistorialDe(null)} articulo={historialDe} />

      <ConfirmDialog
        open={!!aEliminar}
        onOpenChange={(v) => !v && setAEliminar(null)}
        peligro
        titulo="Quitar el artículo del catálogo"
        descripcion={
          <>
            Se quitará <span className="font-semibold">{aEliminar?.nombre}</span> de la lista de consumibles.
          </>
        }
        aviso="Si nunca tuvo movimientos se borra por completo. Si ya los tuvo se da de baja en su lugar, porque su historial es parte del libro de inventario y no se puede reescribir. Al terminar se te dirá cuál de las dos pasó."
        textoConfirmar="Sí, quitarlo"
        textoCancelar="Cancelar"
        cargando={eliminando}
        onConfirmar={confirmarEliminar}
      />
    </div>
  );
}
