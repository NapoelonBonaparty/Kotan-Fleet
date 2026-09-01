import { useEffect, useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Loader2, Radio, Save, ScanLine, Wrench } from "lucide-react";
import { toast } from "sonner";

import { BarraConexion } from "@/components/common/BarraConexion";
import { CabeceraDialogo, CAMPO_CLS, CampoFormulario, SELECT_CLS } from "@/components/common/Formulario";
import { SelectorBuscable } from "@/components/common/SelectorBuscable";
import { CamaraEscaner } from "@/components/scanner/CamaraEscaner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/AuthContext";
import { COLLECTIONS } from "@/lib/collections";
import { cn } from "@/lib/utils";
import { EvidenciasSection } from "@/modules/clients/EvidenciasSection";
import { GRUPOS_EVIDENCIAS_VEHICULO } from "@/modules/vehicles/evidenciasVehiculo";
import { buscarGpsPorImei, cerrarInstalacion, completarPerfilVehiculo } from "@/services/instalacionCampoService";
import { MARCA_OTRA, MARCAS_VEHICULO, MODELO_OTRO, MODELOS_POR_MARCA } from "@/data/vehiculosCatalogo";
import { TIPO_SERVICIO_MANTENIMIENTO_LABELS, type Cliente, type DispositivoGps, type Mantenimiento, type Vehiculo } from "@/types";

/**
 * El trabajo del instalador, paso por paso, en el celular (paso 49).
 *
 * POR QUÉ EN PASOS Y NO UN FORMULARIO LARGO: el instalador está de pie, junto al carro, con una
 * mano ocupada y a veces bajo el sol. Un formulario de 15 campos en esa postura se llena mal o no
 * se llena. Aquí cada pantalla pide UNA cosa, con un botón grande para avanzar, y siempre se puede
 * regresar a corregir.
 *
 * QUÉ SE AUTOMATIZA (y siempre se puede corregir a mano):
 *  - El vehículo ya viene de la orden: no hay que buscarlo.
 *  - El IMEI se escanea con la cámara y el equipo se identifica solo.
 *  - Marca y modelo salen del catálogo con buscador.
 *
 * TODO ESTO FUNCIONA SIN SEÑAL. Ver `instalacionCampoService` para el detalle de qué se encola y
 * qué espera servidor (solo el enlace GPS↔vehículo, que necesita transacción para ser seguro).
 */

const PASOS = ["Unidad", "Equipo", "Fotos", "Cierre"] as const;
type Paso = (typeof PASOS)[number];

interface InstalacionDialogProps {
  open: boolean;
  onOpenChange: (abierto: boolean) => void;
  orden: Mantenimiento;
  vehiculo: Vehiculo | null;
  cliente: Cliente | null;
}

export function InstalacionDialog({ open, onOpenChange, orden, vehiculo, cliente }: InstalacionDialogProps) {
  const { usuario } = useAuth();
  const [paso, setPaso] = useState<Paso>("Unidad");
  const [guardando, setGuardando] = useState(false);
  const yaTerminada = orden.estatus === "COMPLETADO";

  // Perfil del vehículo — lo que el instalador puede completar en sitio.
  const [marca, setMarca] = useState("");
  const [modelo, setModelo] = useState("");
  const [modeloLibre, setModeloLibre] = useState("");
  const [color, setColor] = useState("");
  const [kilometraje, setKilometraje] = useState("");

  // Equipo
  const [imei, setImei] = useState("");
  const [gps, setGps] = useState<DispositivoGps | null>(null);
  const [buscandoGps, setBuscandoGps] = useState(false);
  const [camaraAbierta, setCamaraAbierta] = useState(false);

  const [observaciones, setObservaciones] = useState("");

  useEffect(() => {
    if (!open) return;
    setPaso("Unidad");
    setMarca(vehiculo?.marca ?? "");
    setModelo(vehiculo?.modelo ?? "");
    setModeloLibre("");
    setColor(vehiculo?.color ?? "");
    setKilometraje(vehiculo?.kilometrajeActual ? String(vehiculo.kilometrajeActual) : "");
    setImei("");
    setGps(null);
    setObservaciones(orden.observaciones ?? "");
  }, [open, vehiculo, orden]);

  const modelosDisponibles = useMemo(
    () => (marca && marca !== MARCA_OTRA ? (MODELOS_POR_MARCA[marca] ?? []) : []),
    [marca],
  );

  /** El servicio de esta orden, ¿lleva GPS nuevo? Si no, el paso «Equipo» se salta. */
  const llevaGps = orden.tipoServicio === "INSTALACION_NUEVA" || orden.tipoServicio === "CAMBIO_GPS";
  const pasosVisibles: readonly Paso[] = llevaGps ? PASOS : ["Unidad", "Fotos", "Cierre"];
  const indice = Math.max(0, pasosVisibles.indexOf(paso));

  async function buscarEquipo(codigo: string) {
    const limpio = codigo.replace(/\D/g, "");
    setImei(limpio);
    if (limpio.length < 14) return;
    setBuscandoGps(true);
    try {
      const encontrado = await buscarGpsPorImei(limpio);
      setGps(encontrado);
      if (!encontrado) toast.error("Ese IMEI no está en el inventario. Revísalo o avisa a la oficina.");
      else if (encontrado.estatus !== "EN_STOCK") toast.warning(`Ese equipo aparece como «${encontrado.estatus}», no en stock.`);
      else toast.success(`Equipo encontrado: ${encontrado.marcaModelo}`);
    } catch (error) {
      console.error(error);
      toast.error("No se pudo buscar el equipo. Si no tienes señal, escribe el IMEI y sigue: se valida al subir.");
    } finally {
      setBuscandoGps(false);
    }
  }

  async function guardarPerfil() {
    if (!vehiculo) return;
    const modeloFinal = modelo === MODELO_OTRO ? modeloLibre.trim() : modelo;
    await completarPerfilVehiculo(vehiculo.id, {
      marca: marca === MARCA_OTRA ? undefined : marca,
      modelo: modeloFinal || undefined,
      color: color.trim() || undefined,
      kilometrajeActual: kilometraje ? Number(kilometraje) : undefined,
    });
  }

  async function terminar() {
    if (!usuario || !vehiculo) return;
    setGuardando(true);
    try {
      await guardarPerfil();
      const resultado = await cerrarInstalacion({
        ordenId: orden.id,
        vehiculoId: vehiculo.id,
        gpsId: llevaGps ? gps?.id ?? null : null,
        tecnicoId: usuario.uid,
        observaciones,
      });
      if (resultado.enlacePendiente) toast.warning(resultado.mensaje, { duration: 6000 });
      else toast.success(resultado.mensaje);
      onOpenChange(false);
    } catch (error) {
      console.error(error);
      // Un candado real del negocio (GPS ya usado, vehículo con otro equipo) llega aquí con su
      // mensaje propio: se muestra tal cual, no se disfraza de problema de red.
      toast.error((error as Error).message || "No se pudo cerrar la instalación.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[96vh] w-[96vw] flex-col overflow-hidden rounded-2xl p-0 sm:max-w-lg sm:rounded-3xl">
        <div className="shrink-0 border-b p-5 pb-4">
          <CabeceraDialogo
            icono={Wrench}
            titulo={vehiculo?.placas ?? "Orden de trabajo"}
            descripcion={`${TIPO_SERVICIO_MANTENIMIENTO_LABELS[orden.tipoServicio]}${cliente ? ` · ${cliente.nombreCompleto}` : ""}`}
          />
          {/* Los pasos, siempre a la vista: el instalador sabe dónde va y cuánto falta. */}
          <div className="mt-3.5 flex items-center gap-1.5" role="list" aria-label="Pasos">
            {pasosVisibles.map((p, i) => (
              <button
                key={p}
                type="button"
                role="listitem"
                onClick={() => setPaso(p)}
                data-paso={p}
                aria-current={p === paso ? "step" : undefined}
                className={cn(
                  "flex-1 rounded-full py-1.5 text-[10px] font-bold uppercase tracking-wider transition-colors duration-rapida",
                  i < indice && "bg-primary/15 text-primary",
                  p === paso && "bg-primary text-primary-foreground",
                  i > indice && "bg-muted text-muted-foreground",
                )}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          <BarraConexion className="mb-4" />

          {paso === "Unidad" && (
            <div className="space-y-4">
              <p className="text-xs text-muted-foreground">
                Confirma o completa los datos de la unidad. Lo que ya sabíamos viene lleno; corrige lo que no coincida.
              </p>
              <CampoFormulario etiqueta="Marca" htmlFor="campo-marca">
                <SelectorBuscable
                  id="campo-marca"
                  valor={marca}
                  opciones={MARCAS_VEHICULO}
                  opcionOtra={MARCA_OTRA}
                  placeholder="Elige la marca"
                  textoVacio="Ninguna marca coincide."
                  onCambio={(v) => {
                    setMarca(v);
                    setModelo("");
                  }}
                  className={SELECT_CLS}
                />
              </CampoFormulario>
              <CampoFormulario etiqueta="Modelo" htmlFor="campo-modelo">
                {marca && marca !== MARCA_OTRA ? (
                  <SelectorBuscable
                    id="campo-modelo"
                    valor={modelo}
                    opciones={modelosDisponibles}
                    opcionOtra={MODELO_OTRO}
                    placeholder="Elige el modelo"
                    textoVacio="Ningún modelo coincide."
                    onCambio={(v, texto) => {
                      setModelo(v);
                      if (v === MODELO_OTRO) setModeloLibre(texto || modeloLibre);
                    }}
                    className={SELECT_CLS}
                  />
                ) : (
                  <Input id="campo-modelo" value={modeloLibre} onChange={(e) => setModeloLibre(e.target.value)} placeholder="Escribe el modelo" className={CAMPO_CLS} />
                )}
              </CampoFormulario>
              {modelo === MODELO_OTRO && (
                <Input value={modeloLibre} onChange={(e) => setModeloLibre(e.target.value)} placeholder="Escribe el modelo" className={CAMPO_CLS} />
              )}
              <div className="grid grid-cols-2 gap-3">
                <CampoFormulario etiqueta="Color" htmlFor="campo-color">
                  <Input id="campo-color" value={color} onChange={(e) => setColor(e.target.value)} placeholder="Ej. Blanco" className={CAMPO_CLS} />
                </CampoFormulario>
                <CampoFormulario etiqueta="Kilometraje" htmlFor="campo-km">
                  <Input id="campo-km" type="number" inputMode="numeric" value={kilometraje} onChange={(e) => setKilometraje(e.target.value)} placeholder="0" className={CAMPO_CLS} />
                </CampoFormulario>
              </div>
            </div>
          )}

          {paso === "Equipo" && (
            <div className="space-y-4">
              <p className="text-xs text-muted-foreground">
                Escanea el código de la etiqueta del GPS, o escribe el IMEI si el código no se deja leer.
              </p>
              {/* El botón grande primero: escanear es el camino normal, teclear es el respaldo. */}
              <Button onClick={() => setCamaraAbierta(true)} className="h-14 w-full gap-2 rounded-2xl text-base font-semibold">
                <ScanLine className="h-5 w-5" />
                Escanear el IMEI
              </Button>
              <CampoFormulario etiqueta="O escríbelo a mano" htmlFor="campo-imei">
                <Input
                  id="campo-imei"
                  value={imei}
                  onChange={(e) => setImei(e.target.value.replace(/\D/g, ""))}
                  onBlur={() => void buscarEquipo(imei)}
                  inputMode="numeric"
                  maxLength={15}
                  placeholder="15 dígitos"
                  className={cn(CAMPO_CLS, "font-mono text-base")}
                />
              </CampoFormulario>
              {buscandoGps && (
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Buscando el equipo…
                </p>
              )}
              {gps && (
                <div data-gps-encontrado="" className="space-y-1 rounded-2xl border border-emerald-600/25 bg-emerald-500/5 p-3.5">
                  <div className="flex items-center gap-2">
                    <Radio className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <p className="font-semibold">{gps.marcaModelo}</p>
                    <Badge variant={gps.estatus === "EN_STOCK" ? "success" : "warning"} className="ml-auto">
                      {gps.estatus === "EN_STOCK" ? "En stock" : gps.estatus}
                    </Badge>
                  </div>
                  <p className="font-mono text-xs text-muted-foreground">IMEI {gps.imei}</p>
                </div>
              )}
            </div>
          )}

          {paso === "Fotos" && (
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground">
                Las fotos se guardan en el teléfono al instante y suben solas cuando haya internet. Puedes seguir aunque no tengas señal.
              </p>
              {vehiculo ? (
                <EvidenciasSection
                  parentCollection={COLLECTIONS.VEHICULOS}
                  parentId={vehiculo.id}
                  grupos={GRUPOS_EVIDENCIAS_VEHICULO}
                  titulo="Evidencia del trabajo"
                  descripcion="Antes, durante y después — es lo que respalda la instalación."
                />
              ) : (
                <p className="text-xs text-warning">Esta orden no tiene vehículo asignado; avisa a la oficina.</p>
              )}
            </div>
          )}

          {paso === "Cierre" && (
            <div className="space-y-4">
              <CampoFormulario etiqueta="Observaciones" htmlFor="campo-obs" ayuda="Lo que la oficina debe saber: dónde quedó el equipo, algo raro del vehículo, etc.">
                <Textarea id="campo-obs" value={observaciones} onChange={(e) => setObservaciones(e.target.value)} rows={4} className={cn(CAMPO_CLS, "resize-y")} />
              </CampoFormulario>
              <div className="space-y-1.5 rounded-2xl border bg-muted/20 p-3.5 text-xs">
                <p className="font-bold uppercase tracking-wider text-muted-foreground">Resumen</p>
                <p><span className="text-muted-foreground">Unidad:</span> <span className="font-mono font-semibold">{vehiculo?.placas}</span> — {marca} {modelo === MODELO_OTRO ? modeloLibre : modelo}</p>
                {llevaGps && <p><span className="text-muted-foreground">Equipo:</span> {gps ? `${gps.marcaModelo} · IMEI ${gps.imei}` : "sin equipo seleccionado"}</p>}
                <p><span className="text-muted-foreground">Servicio:</span> {TIPO_SERVICIO_MANTENIMIENTO_LABELS[orden.tipoServicio]}</p>
              </div>
              {llevaGps && !gps && (
                <p className="rounded-xl border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
                  No has identificado el equipo. Puedes cerrar de todos modos y la oficina lo enlaza después, pero es mejor escanearlo ahora.
                </p>
              )}
            </div>
          )}
        </div>

        {/* El pie fijo: los botones no se van con el scroll, que en celular es lo que más molesta. */}
        <div className="flex shrink-0 items-center gap-2 border-t p-4">
          {indice > 0 && (
            <Button variant="outline" onClick={() => setPaso(pasosVisibles[indice - 1])} className="h-12 rounded-xl px-4">
              <ChevronLeft className="h-4 w-4" />
              <span className="sr-only">Anterior</span>
            </Button>
          )}
          {indice < pasosVisibles.length - 1 ? (
            <Button onClick={() => setPaso(pasosVisibles[indice + 1])} className="h-12 flex-1 gap-2 rounded-xl text-sm font-semibold">
              Siguiente
              <ChevronRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button onClick={() => void terminar()} disabled={guardando || yaTerminada} className="h-12 flex-1 gap-2 rounded-xl text-sm font-semibold">
              {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : yaTerminada ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
              {yaTerminada ? "Ya entregada" : "Terminar y entregar"}
            </Button>
          )}
        </div>
      </DialogContent>

      <CamaraEscaner
        abierto={camaraAbierta}
        onOpenChange={setCamaraAbierta}
        onLeer={(codigo) => void buscarEquipo(codigo)}
        titulo="Escanear el IMEI del GPS"
        descripcion="Apunta al código de barras o QR de la etiqueta del equipo."
      />
    </Dialog>
  );
}
