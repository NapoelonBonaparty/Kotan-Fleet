import { useMemo, useRef, useState } from "react";
import { Camera, CheckCircle2, Edit3, Loader2, Package, PackagePlus, Plus, Radio, Save, Smartphone, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { PageContainer } from "@/components/layout/PageContainer";
import { CamaraEscaner } from "@/components/scanner/CamaraEscaner";
import { QuickScanBar } from "@/components/scanner/QuickScanBar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useFiltroEnUrl } from "@/hooks/useUrlEstado";
import { BatchRowEditDialog } from "@/modules/inventory/BatchRowEditDialog";
import { ConsumiblesSection } from "@/modules/inventory/ConsumiblesSection";
import { GpsSection } from "@/modules/inventory/GpsSection";
import { SimsSection } from "@/modules/inventory/SimsSection";
import { useInventarioGps, type EstadoFormularioGps } from "@/modules/inventory/useInventarioGps";
import { imeiExists, registrarIngresoLote } from "@/services/gpsService";
import { MARCAS_GPS, type MarcaGPS } from "@/types";
import { playBeep } from "@/utils/beep";
import { hayCamaraDisponible } from "@/utils/camara";
import { isValidImei } from "@/utils/validators";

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

export default function InventoryIntakePage() {
  const [activeTab, setActiveTab] = useFiltroEnUrl<string>("tab", "inventario");

  const datos = useInventarioGps();

  /** El formulario de GPS lo abren el botón de arriba (nuevo) y el lápiz de cada renglón (editar). */
  const [formulario, setFormulario] = useState<EstadoFormularioGps>({ abierto: false, gps: null });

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
                  setFormulario({ abierto: true, gps: null });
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
              <span>GPS ({datos.dispositivos.length})</span>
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
          <GpsSection
            datos={datos}
            formulario={formulario}
            onFormulario={setFormulario}
            accionesSinEquipos={
              <>
                <Button size="sm" onClick={() => setFormulario({ abierto: true, gps: null })}>
                  <Plus className="mr-1 h-4 w-4" />
                  Registrar primer GPS
                </Button>
                <Button size="sm" variant="outline" onClick={() => setActiveTab("masivo")}>
                  <PackagePlus className="mr-1 h-4 w-4" />
                  Recepción masiva
                </Button>
              </>
            }
          />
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

      {/* MODAL: EDITAR FILA EN LOTE MASIVO */}
      <BatchRowEditDialog
        open={editRowOpen}
        onOpenChange={setEditRowOpen}
        row={rowParaEditar}
        onSave={handleGuardarEdicionFila}
      />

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
