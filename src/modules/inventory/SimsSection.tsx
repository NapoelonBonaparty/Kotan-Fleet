import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, DownloadCloud, Link2, Link2Off, Loader2, Pencil, Plus, Radio, Search, Smartphone, Trash2 } from "lucide-react";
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
import { usePaginacion } from "@/hooks/usePaginacion";
import { subscribeDispositivosGps } from "@/services/gpsService";
import { asignarSimAGps, eliminarLineaSim, importarSimsDesdeGps, liberarSimDeGps, subscribeLineasSim } from "@/services/simService";
import { esFaltaDePermisos, mensajeErrorFirestore } from "@/utils/erroresFirestore";
import { formatearTelefono, formatMoneda, incluyeTexto, normalizarTexto } from "@/utils/format";
import { ESTATUS_SIM, ESTATUS_SIM_LABELS, type DispositivoGps, type EstatusSim, type LineaSim } from "@/types";
import { SimFormDialog } from "./SimFormDialog";

const COLOR_ESTATUS: Record<EstatusSim, string> = {
  EN_STOCK: "border-emerald-500/40 text-emerald-700 dark:text-emerald-400",
  ASIGNADA: "border-blue-500/40 text-blue-700 dark:text-blue-400",
  SUSPENDIDA: "border-amber-500/40 text-amber-700 dark:text-amber-400",
  BAJA: "border-destructive/40 text-destructive",
};

/**
 * Líneas SIM: el catálogo de chips, separado del rastreador que los lleva puesto.
 *
 * Lo que esta pantalla contesta y antes no se podía contestar: qué líneas hay, cuáles están libres,
 * en qué equipo está cada una, y cuánto se paga al mes en telefonía.
 */
export function SimsSection() {
  const [lineas, setLineas] = useState<LineaSim[]>([]);
  const [gps, setGps] = useState<DispositivoGps[]>([]);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [esPermisos, setEsPermisos] = useState(false);

  const [busqueda, setBusqueda] = useState("");
  const [filtroEstatus, setFiltroEstatus] = useState<EstatusSim | "TODOS">("TODOS");

  const [formOpen, setFormOpen] = useState(false);
  const [editando, setEditando] = useState<LineaSim | null>(null);
  const [asignando, setAsignando] = useState<LineaSim | null>(null);
  const [gpsElegido, setGpsElegido] = useState("");
  const [liberando, setLiberando] = useState<LineaSim | null>(null);
  const [aEliminar, setAEliminar] = useState<LineaSim | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [importando, setImportando] = useState(false);

  useEffect(() => {
    const cancelarSims = subscribeLineasSim(
      (lista) => {
        setLineas(lista);
        setErrorCarga(null);
        setEsPermisos(false);
        setCargando(false);
      },
      (error) => {
        console.error(error);
        setErrorCarga(mensajeErrorFirestore(error, "cargar las líneas SIM"));
        setEsPermisos(esFaltaDePermisos(error));
        setCargando(false);
      },
    );
    const cancelarGps = subscribeDispositivosGps(setGps, console.error);
    return () => {
      cancelarSims();
      cancelarGps();
    };
  }, []);

  const gpsPorId = useMemo(() => new Map(gps.map((g) => [g.id, g])), [gps]);
  /** Equipos que hoy no traen chip: son los únicos a los que tiene sentido asignarle uno. */
  const gpsSinSim = useMemo(() => gps.filter((g) => !g.simId), [gps]);

  const filtradas = useMemo(() => {
    const q = normalizarTexto(busqueda);
    return lineas.filter((l) => {
      if (filtroEstatus !== "TODOS" && l.estatus !== filtroEstatus) return false;
      if (!q) return true;
      const equipo = l.gpsId ? gpsPorId.get(l.gpsId) : null;
      return incluyeTexto(l.numero, q) || incluyeTexto(l.iccid, q) || incluyeTexto(l.carrier, q) || incluyeTexto(equipo?.imei, q);
    });
  }, [lineas, busqueda, filtroEstatus, gpsPorId]);

  const paginacion = usePaginacion(filtradas);

  const enStock = useMemo(() => lineas.filter((l) => l.estatus === "EN_STOCK").length, [lineas]);
  const asignadas = useMemo(() => lineas.filter((l) => l.estatus === "ASIGNADA").length, [lineas]);
  /** Solo lo que se está pagando: una línea dada de baja ya no cuesta. */
  const gastoMensual = useMemo(
    () => lineas.filter((l) => l.estatus !== "BAJA").reduce((s, l) => s + (l.costoMensual ?? 0), 0),
    [lineas],
  );

  async function correr(que: string, accion: () => Promise<void>) {
    setOcupado(true);
    try {
      await accion();
    } catch (error) {
      console.error(error);
      toast.error(mensajeErrorFirestore(error, que));
    } finally {
      setOcupado(false);
    }
  }

  async function handleImportar() {
    setImportando(true);
    try {
      const r = await importarSimsDesdeGps();
      if (r.creadas === 0 && r.vinculadas === 0) {
        toast.info("No había líneas nuevas que importar: todos los equipos con chip ya están vinculados.");
      } else {
        toast.success(`Se crearon ${r.creadas} línea(s) y se vincularon ${r.vinculadas} equipo(s).`);
      }
      if (r.repetidos.length > 0) {
        toast.warning(
          `Ojo: ${r.repetidos.length} número(s) aparecían en más de un equipo (${r.repetidos.slice(0, 3).join(", ")}). ` +
            "Se creó una sola línea por número; revisa cuál equipo la tiene de verdad.",
        );
      }
    } catch (error) {
      console.error(error);
      toast.error(mensajeErrorFirestore(error, "importar las líneas desde los GPS"));
    } finally {
      setImportando(false);
    }
  }

  const etiquetaGps = (g?: DispositivoGps | null) => (g ? `IMEI ${g.imei} — ${g.marcaModelo}` : "—");

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="border p-3 shadow-sm">
          <div className="flex items-start justify-between">
            <p className="text-xs font-medium text-muted-foreground">Líneas</p>
            <Smartphone className="h-4 w-4 text-muted-foreground" />
          </div>
          <p className="mt-1 text-2xl font-bold">{lineas.length}</p>
          <p className="text-[11px] text-muted-foreground">En el catálogo</p>
        </Card>
        <Card className="border-emerald-500/20 bg-emerald-500/5 p-3 shadow-sm">
          <div className="flex items-start justify-between">
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">Libres</p>
            <Link2Off className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-1 text-2xl font-bold text-emerald-700 dark:text-emerald-400">{enStock}</p>
          <p className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80">Listas para poner</p>
        </Card>
        <Card className="border-blue-500/20 bg-blue-500/5 p-3 shadow-sm">
          <div className="flex items-start justify-between">
            <p className="text-xs font-medium text-blue-700 dark:text-blue-400">En un equipo</p>
            <Radio className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-1 text-2xl font-bold text-blue-700 dark:text-blue-400">{asignadas}</p>
          <p className="text-[11px] text-blue-700/80 dark:text-blue-400/80">Puestas en un GPS</p>
        </Card>
        <Card className="border p-3 shadow-sm">
          <div className="flex items-start justify-between">
            <p className="text-xs font-medium text-muted-foreground">Gasto mensual</p>
            <Smartphone className="h-4 w-4 text-muted-foreground" />
          </div>
          <p className="mt-1 text-2xl font-bold">{formatMoneda(gastoMensual)}</p>
          <p className="text-[11px] text-muted-foreground">Sin contar las dadas de baja</p>
        </Card>
      </div>

      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                data-busqueda="" title="Atajo: tecla /" placeholder="Buscar por número, ICCID, compañía o IMEI del equipo…"
                className="pl-9"
                autoComplete="off"
              />
            </div>
            <Select value={filtroEstatus} onValueChange={(v) => setFiltroEstatus(v as EstatusSim | "TODOS")}>
              <SelectTrigger className="sm:w-52">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="TODOS">Todos los estatus</SelectItem>
                {ESTATUS_SIM.map((e) => (
                  <SelectItem key={e} value={e}>
                    {ESTATUS_SIM_LABELS[e]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="outline"
              onClick={handleImportar}
              disabled={importando}
              className="shrink-0 gap-2"
              title="Crear las líneas a partir de los chips ya capturados dentro de cada GPS"
            >
              {importando ? <Loader2 className="h-4 w-4 animate-spin" /> : <DownloadCloud className="h-4 w-4" />}
              Importar de los GPS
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
              Nueva línea
            </Button>
          </div>

          <p className="text-xs text-muted-foreground">{filtradas.length} línea(s) con los filtros actuales.</p>

          <div className="tabla-desplazable overflow-x-auto rounded-lg border">
            <Table className="col-movil-2 col-movil-5 col-tableta-5">
              <TableHeader>
                <TableRow>
                  <TableHead>Número</TableHead>
                  <TableHead>Compañía</TableHead>
                  <TableHead>Estatus</TableHead>
                  <TableHead>Equipo</TableHead>
                  <TableHead>Costo</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {cargando ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-12 text-center">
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
                          <p className="w-full rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-left text-xs text-amber-800 dark:text-amber-300">
                            La colección <span className="font-mono">lineas_sim</span> es nueva. Sus reglas ya están en{" "}
                            <span className="font-mono">firestore.rules</span>, pero hay que publicarlas otra vez en Firebase
                            para que esta pestaña pueda leer y escribir.
                          </p>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ) : filtradas.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">
                      {lineas.length === 0 ? (
                        <div className="space-y-3">
                          <p>Todavía no hay líneas dadas de alta.</p>
                          <p className="text-xs">
                            Si tus equipos ya traen el chip capturado, «Importar de los GPS» crea las líneas solo.
                          </p>
                        </div>
                      ) : (
                        "No hay líneas con los filtros actuales."
                      )}
                    </TableCell>
                  </TableRow>
                ) : (
                  paginacion.visibles.map((l) => {
                    const equipo = l.gpsId ? gpsPorId.get(l.gpsId) : null;
                    return (
                      <TableRow key={l.id} className="hover:bg-muted/30">
                        <TableCell>
                          <p className="font-mono text-sm font-semibold">{formatearTelefono(l.numero)}</p>
                          {l.iccid && <p className="font-mono text-[11px] text-muted-foreground">ICCID {l.iccid}</p>}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">{l.carrier}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className={`h-5 text-[10px] ${COLOR_ESTATUS[l.estatus]}`}>
                            {ESTATUS_SIM_LABELS[l.estatus]}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {equipo ? (
                            <span className="font-mono text-xs">{equipo.imei}</span>
                          ) : l.gpsId ? (
                            <span className="text-xs italic">equipo ya no existe</span>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {l.costoMensual != null ? formatMoneda(l.costoMensual) : "—"}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center justify-end gap-0.5">
                            {l.gpsId ? (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="area-tactil h-8 w-8 text-amber-600"
                                title="Quitar del equipo"
                                aria-label={`Quitar la línea ${l.numero} del equipo`}
                                onClick={() => setLiberando(l)}
                              >
                                <Link2Off className="h-4 w-4" />
                              </Button>
                            ) : (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="area-tactil h-8 w-8 text-blue-600"
                                title="Poner en un equipo"
                                aria-label={`Poner la línea ${l.numero} en un equipo`}
                                disabled={l.estatus === "BAJA"}
                                onClick={() => {
                                  setGpsElegido("");
                                  setAsignando(l);
                                }}
                              >
                                <Link2 className="h-4 w-4" />
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="icon"
                              className="area-tactil h-8 w-8"
                              title="Editar"
                              aria-label={`Editar la línea ${l.numero}`}
                              onClick={() => {
                                setEditando(l);
                                setFormOpen(true);
                              }}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="area-tactil h-8 w-8 text-destructive"
                              title="Eliminar"
                              aria-label={`Eliminar la línea ${l.numero}`}
                              onClick={() => setAEliminar(l)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
                <FilaMostrarMas columnas={6} paginacion={paginacion} que="líneas" />
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <SimFormDialog open={formOpen} onOpenChange={setFormOpen} linea={editando} />

      <ConfirmDialog
        open={!!asignando}
        onOpenChange={(v) => !v && setAsignando(null)}
        titulo="Poner la línea en un equipo"
        icono={<Link2 className="h-5 w-5" />}
        descripcion={
          <>
            La línea <span className="font-mono font-semibold">{formatearTelefono(asignando?.numero ?? "")}</span> quedará
            asignada al equipo que elijas, y sus datos se copiarán a la ficha del GPS.
            <span className="mt-3 block">
              <select
                value={gpsElegido}
                onChange={(e) => setGpsElegido(e.target.value)}
                className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
                aria-label="Equipo que recibe la línea"
              >
                <option value="">Elige el equipo…</option>
                {gpsSinSim.map((g) => (
                  <option key={g.id} value={g.id}>
                    {etiquetaGps(g)}
                  </option>
                ))}
              </select>
            </span>
          </>
        }
        aviso={
          gpsSinSim.length === 0
            ? "Todos los equipos dados de alta ya tienen una línea puesta. Quita alguna antes, o da de alta el GPS nuevo primero."
            : undefined
        }
        textoConfirmar="Asignar"
        textoCancelar="Cancelar"
        cargando={ocupado}
        onConfirmar={() => {
          if (!asignando || !gpsElegido) {
            toast.error("Elige primero el equipo que recibe la línea.");
            return;
          }
          const linea = asignando;
          const destino = gpsElegido;
          void correr("asignar la línea", async () => {
            await asignarSimAGps(linea.id, destino);
            toast.success("Línea asignada al equipo.");
            setAsignando(null);
          });
        }}
      />

      <ConfirmDialog
        open={!!liberando}
        onOpenChange={(v) => !v && setLiberando(null)}
        titulo="Quitar la línea del equipo"
        descripcion={
          <>
            La línea <span className="font-mono font-semibold">{formatearTelefono(liberando?.numero ?? "")}</span> regresa a
            stock y el equipo queda sin chip.
          </>
        }
        aviso="Los campos de SIM del GPS se vacían al mismo tiempo, para que no quede diciendo que trae un chip que ya no tiene."
        textoConfirmar="Sí, quitarla"
        textoCancelar="Cancelar"
        cargando={ocupado}
        onConfirmar={() => {
          if (!liberando) return;
          const linea = liberando;
          void correr("quitar la línea del equipo", async () => {
            await liberarSimDeGps(linea.id);
            toast.success("Línea liberada. Quedó en stock.");
            setLiberando(null);
          });
        }}
      />

      <ConfirmDialog
        open={!!aEliminar}
        onOpenChange={(v) => !v && setAEliminar(null)}
        peligro
        titulo="Eliminar la línea"
        descripcion={
          <>
            Se eliminará <span className="font-mono font-semibold">{formatearTelefono(aEliminar?.numero ?? "")}</span> del
            catálogo.
          </>
        }
        aviso="Si la línea está puesta en un equipo no se podrá borrar: quítala primero. Si solo la diste de baja con la compañía, conviene marcarla como «Baja» en vez de eliminarla, para conservar el registro."
        textoConfirmar="Sí, eliminar"
        textoCancelar="Cancelar"
        cargando={ocupado}
        onConfirmar={() => {
          if (!aEliminar) return;
          const linea = aEliminar;
          void correr("eliminar la línea", async () => {
            await eliminarLineaSim(linea);
            toast.success("Línea eliminada.");
            setAEliminar(null);
          });
        }}
      />
    </div>
  );
}
