import { useEffect, useRef, useState } from "react";
import { Barcode, Camera, CheckCircle2, Cpu, Hash, Loader2, Radio, ScanLine, Save, Smartphone } from "lucide-react";
import { toast } from "sonner";

import { ConfirmarDescarte } from "@/components/common/ConfirmarDescarte";
import {
  CabeceraDialogo,
  CampoFormulario,
  CAMPO_CLS,
  CAMPO_CON_ICONO_CLS,
  PieFormulario,
  SeccionFormulario,
  SELECT_CLS,
} from "@/components/common/Formulario";
import { CamaraEscaner } from "@/components/scanner/CamaraEscaner";
import { hayCamaraDisponible } from "@/utils/camara";
import { leerEtiquetaGps } from "@/services/gpsLabelOcrService";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { actualizarDispositivoGps, crearDispositivoGps, imeiExists } from "@/services/gpsService";
import { listarStaffActivo } from "@/services/usuarioService";
import { asignarSimAGps, crearLineaSim, liberarSimDeGps, subscribeLineasSim } from "@/services/simService";
import { SimFormDialog } from "./SimFormDialog";
import { SelectorBuscable } from "@/components/common/SelectorBuscable";
import { formatearTelefono, formatMoneda } from "@/utils/format";
import { mensajeErrorFirestore } from "@/utils/erroresFirestore";
import { useCierreSeguro } from "@/hooks/useCierreSeguro";
import { isValidImei } from "@/utils/validators";
import { ESTATUS_GPS_LABELS, MARCAS_GPS, type DispositivoGps, type EstatusGPS, type LineaSim, type SimCarrier, type Usuario } from "@/types";

interface GpsFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  gps?: DispositivoGps | null;
  onSuccess?: () => void;
}

const ESTATUS_OPTIONS: EstatusGPS[] = ["EN_STOCK", "EN_REPARACION", "BAJA_DEFECTUOSO", "EXTRAVIADO"];

export function GpsFormDialog({ open, onOpenChange, gps, onSuccess }: GpsFormDialogProps) {
  const isEditing = !!gps;

  const [imei, setImei] = useState("");
  const [camaraAbierta, setCamaraAbierta] = useState(false);
  const etiquetaInputRef = useRef<HTMLInputElement>(null);
  const [leyendoEtiqueta, setLeyendoEtiqueta] = useState(false);
  /** Qué campos acaba de llenar la foto. Se muestra un momento para que se revisen. */
  const [camposDeEtiqueta, setCamposDeEtiqueta] = useState<string[] | null>(null);
  const [marcaSelect, setMarcaSelect] = useState<string>("Coban");
  const [modeloDetalle, setModeloDetalle] = useState("");
  const [numeroSerie, setNumeroSerie] = useState("");
  /** Línea elegida para este equipo. "" = sin chip. */
  const [simIdElegida, setSimIdElegida] = useState("");
  const [lineas, setLineas] = useState<LineaSim[]>([]);
  const [simFormOpen, setSimFormOpen] = useState(false);
  /** Número tecleado en el buscador de líneas cuando no hubo coincidencias: viaja al alta de la
   *  línea nueva para no escribirlo dos veces. */
  const [numeroPrefill, setNumeroPrefill] = useState("");
  const [convirtiendo, setConvirtiendo] = useState(false);
  /** Chip escrito a mano en el propio GPS, de antes de que existiera la colección de líneas. */
  const [simHeredado, setSimHeredado] = useState<{ numero: string; carrier?: SimCarrier; iccid?: string } | null>(null);
  const [estatus, setEstatus] = useState<EstatusGPS>("EN_STOCK");
  const [tecnicoId, setTecnicoId] = useState<string>("");

  const [staff, setStaff] = useState<Usuario[]>([]);
  const [guardando, setGuardando] = useState(false);
  /** true en cuanto se escribe o se cambia un desplegable. `onInput` en el <form> cubre todos los
   *  campos de texto de un golpe; los Select de Radix no emiten eventos nativos, así que esos se
   *  marcan a mano en su onValueChange. */
  const [tocado, setTocado] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTocado(false);
    setCamposDeEtiqueta(null);

    listarStaffActivo().then(setStaff).catch(console.error);

    if (gps) {
      setImei(gps.imei);
      // Analizar si la marca almacenada coincide con alguna predefinida
      const matchMarca = MARCAS_GPS.find((m) => gps.marcaModelo.toLowerCase().startsWith(m.toLowerCase()));
      if (matchMarca) {
        setMarcaSelect(matchMarca);
        const sub = gps.marcaModelo.slice(matchMarca.length).trim().replace(/^[-/:]\s*/, "");
        setModeloDetalle(sub);
      } else {
        setMarcaSelect("Otro");
        setModeloDetalle(gps.marcaModelo);
      }
      setNumeroSerie(gps.numeroSerie ?? "");
      setSimIdElegida(gps.simId ?? "");
      setSimHeredado(
        !gps.simId && gps.simCardNumero
          ? { numero: gps.simCardNumero, carrier: gps.simCarrier, iccid: gps.simIccid }
          : null,
      );
      setEstatus(gps.estatus);
      setTecnicoId(gps.tecnicoResponsableId ?? "");
    } else {
      setImei("");
      setMarcaSelect("Coban");
      setModeloDetalle("");
      setNumeroSerie("");
      setSimIdElegida("");
      setSimHeredado(null);
      setEstatus("EN_STOCK");
      setTecnicoId("");
    }
  }, [open, gps]);

  /**
   * Una foto de la etiqueta llena lo que pueda. REGLA: solo toca campos VACÍOS — lo que la persona
   * ya escribió a mano manda siempre, igual que en el escaneo de INE y en `decodeVin`.
   */
  async function manejarFotoEtiqueta(file: File) {
    setLeyendoEtiqueta(true);
    setCamposDeEtiqueta(null);
    try {
      const { campos, origenImei } = await leerEtiquetaGps(file);
      const llenados: string[] = [];

      if (campos.imei && !imei.trim()) {
        setImei(campos.imei);
        llenados.push(origenImei === "codigo" ? "IMEI (del código)" : "IMEI");
      }
      if (campos.numeroSerie && !numeroSerie.trim()) {
        setNumeroSerie(campos.numeroSerie);
        llenados.push("número de serie");
      }
      // La marca solo se cambia si sigue en el valor por omisión: si ya la eligieron, se respeta.
      if (campos.marca && marcaSelect === "Coban" && !modeloDetalle.trim()) {
        setMarcaSelect(campos.marca);
        llenados.push("marca");
      }
      if (campos.modelo && !modeloDetalle.trim()) {
        setModeloDetalle(campos.modelo);
        llenados.push("modelo");
      }

      if (llenados.length === 0) {
        toast.error("No pude leer datos nuevos de esa foto. Acerca más la etiqueta o captúralos a mano.");
        return;
      }
      setTocado(true);
      setCamposDeEtiqueta(llenados);
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : "No se pudo leer la etiqueta. Puedes capturar los datos a mano.");
    } finally {
      setLeyendoEtiqueta(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    const cancelar = subscribeLineasSim(setLineas, console.error);
    return cancelar;
  }, [open]);

  /** Elegibles: las que están en stock, más la que este equipo ya trae puesta. */
  const lineasDisponibles = lineas.filter((l) => l.estatus === "EN_STOCK" || l.id === simIdElegida);
  const lineaElegida = lineas.find((l) => l.id === simIdElegida) ?? null;

  /** Convierte el chip escrito a mano en una línea de verdad y la deja elegida. */
  async function convertirSimHeredado() {
    if (!simHeredado) return;
    setConvirtiendo(true);
    try {
      const nuevoId = await crearLineaSim({
        numero: simHeredado.numero,
        iccid: simHeredado.iccid,
        carrier: simHeredado.carrier ?? "Otro",
      });
      setSimIdElegida(nuevoId);
      setSimHeredado(null);
      setTocado(true);
      toast.success("Línea creada. Se guardará junto con el equipo.");
    } catch (error) {
      console.error(error);
      toast.error(mensajeErrorFirestore(error, "convertir el chip en una línea"));
    } finally {
      setConvirtiendo(false);
    }
  }

  /**
   * Deja de acuerdo al equipo y a la línea DESPUÉS de guardar el GPS.
   *
   * Va aparte del `crear`/`actualizar` a propósito: `asignarSimAGps` y `liberarSimDeGps` escriben
   * los dos documentos en una transacción, y son el único lugar del proyecto que sabe hacerlo bien.
   * Duplicar esa lógica aquí habría sido la forma segura de que algún día se desincronizaran.
   */
  async function conciliarLinea(gpsId: string, simAnterior: string) {
    if (simIdElegida === simAnterior) return;
    if (simAnterior) await liberarSimDeGps(simAnterior);
    if (simIdElegida) await asignarSimAGps(simIdElegida, gpsId);
  }

  async function handleGuardar(e: React.FormEvent) {
    e.preventDefault();
    const cleanImei = imei.trim();

    if (!cleanImei) {
      toast.error("El IMEI o identificador es obligatorio.");
      return;
    }

    if (!isValidImei(cleanImei)) {
      toast.error("El IMEI debe tener entre 8 y 20 caracteres alfanuméricos válidos.");
      return;
    }

    // Construir texto de Marca/Modelo
    let finalMarcaModelo = marcaSelect;
    if (marcaSelect === "Otro") {
      finalMarcaModelo = modeloDetalle.trim() || "Otro";
    } else if (modeloDetalle.trim()) {
      finalMarcaModelo = `${marcaSelect} ${modeloDetalle.trim()}`;
    }

    setGuardando(true);
    try {
      const existe = await imeiExists(cleanImei, gps?.id);
      if (existe) {
        toast.error(`El IMEI "${cleanImei}" ya está registrado en otro dispositivo.`);
        setGuardando(false);
        return;
      }

      if (isEditing && gps) {
        await actualizarDispositivoGps(gps.id, {
          imei: cleanImei,
          marcaModelo: finalMarcaModelo,
          numeroSerie: numeroSerie.trim() || undefined,
          estatus: gps.vehiculoId ? gps.estatus : estatus, // no cambiar estatus a mano si está instalado en auto
          tecnicoResponsableId: tecnicoId || null,
        });
        await conciliarLinea(gps.id, gps.simId ?? "");
        toast.success("Dispositivo GPS actualizado correctamente.");
      } else {
        const nuevoId = await crearDispositivoGps({
          imei: cleanImei,
          marcaModelo: finalMarcaModelo,
          numeroSerie: numeroSerie.trim() || undefined,
          estatus: "EN_STOCK",
          tecnicoResponsableId: tecnicoId || null,
        });
        await conciliarLinea(nuevoId, "");
        toast.success("Dispositivo GPS registrado en stock.");
      }

      onOpenChange(false);
      onSuccess?.();
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : "Error al guardar dispositivo GPS.");
    } finally {
      setGuardando(false);
    }
  }

  const guarda = useCierreSeguro(tocado && !guardando, onOpenChange);

  return (
    <Dialog open={open} onOpenChange={guarda.alCambiarApertura}>
      <DialogContent
        className="w-[96vw] max-h-[96vh] overflow-y-auto rounded-2xl border-slate-200/90 p-6 shadow-2xl dark:border-slate-800 sm:max-w-2xl sm:rounded-3xl sm:p-7"
        onOpenAutoFocus={(evento) => {
          evento.preventDefault();
          document.getElementById("gps-imei")?.focus();
        }}
      >
        <form onSubmit={handleGuardar} onInput={() => setTocado(true)} className="space-y-4">
          <CabeceraDialogo
            icono={Radio}
            titulo={isEditing ? "Editar dispositivo GPS" : "Registrar nuevo GPS"}
            descripcion={
              isEditing ? "Actualiza los datos técnicos o de SIM del rastreador." : "Ingreso individual al inventario general."
            }
          />

          {/* Antes esto eran dos botones sueltos en la cabecera, «Leer etiqueta» y «Escanear IMEI»,
              y nadie sabía cuál usar ni en qué se diferenciaban. Ahora es una sección con nombre y
              cada opción dice qué llena y qué necesita el equipo. */}
          <SeccionFormulario
            titulo="Capturar desde el equipo"
            descripcion="Opcional. Puedes escribir todo a mano más abajo."
          >
            <div className="grid gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={leyendoEtiqueta}
                onClick={() => etiquetaInputRef.current?.click()}
                className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left transition-all hover:border-primary/40 hover:bg-primary/5 active:scale-[0.99] disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900"
              >
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  {leyendoEtiqueta ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanLine className="h-4 w-4" />}
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold">
                    {leyendoEtiqueta ? "Leyendo la etiqueta…" : "Foto de la etiqueta"}
                  </span>
                  <span className="block text-[11px] leading-snug text-muted-foreground">
                    Una foto y se llenan IMEI, marca, modelo y número de serie.
                  </span>
                </span>
              </button>

              <button
                type="button"
                disabled={!hayCamaraDisponible()}
                onClick={() => setCamaraAbierta(true)}
                className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left transition-all hover:border-primary/40 hover:bg-primary/5 active:scale-[0.99] disabled:opacity-60 disabled:hover:border-slate-200 disabled:hover:bg-white dark:border-slate-700 dark:bg-slate-900 dark:disabled:hover:bg-slate-900"
              >
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Camera className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold">Escanear solo el código</span>
                  <span className="block text-[11px] leading-snug text-muted-foreground">
                    {hayCamaraDisponible()
                      ? "Apunta la cámara al código de barras o QR. Llena únicamente el IMEI."
                      : "Necesita cámara: este equipo no tiene o el navegador no la permite."}
                  </span>
                </span>
              </button>
            </div>
          </SeccionFormulario>

          {/* `capture="environment"` hace que el celular abra directo la cámara trasera. */}
          <input
            ref={etiquetaInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void manejarFotoEtiqueta(file);
            }}
          />

          {camposDeEtiqueta && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl border border-primary/25 bg-primary/5 px-3.5 py-2 text-xs font-medium text-primary animate-in fade-in slide-in-from-top-1 duration-normal ease-out"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Etiqueta leída: se llenó {camposDeEtiqueta.join(", ")}. Revisa los datos antes de guardar.
              </span>
            </div>
          )}

          <CampoFormulario etiqueta="IMEI / Identificador del GPS" htmlFor="gps-imei" icono={Barcode} obligatorio>
            <Input
              id="gps-imei"
              value={imei}
              onChange={(e) => setImei(e.target.value)}
              placeholder="Ej. 865123045678901 o serie"
              className={cn(CAMPO_CLS, CAMPO_CON_ICONO_CLS, "font-mono")}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="characters"
              spellCheck={false}
              required
            />
          </CampoFormulario>

          <div className="grid gap-3 sm:grid-cols-2">
            <CampoFormulario etiqueta="Marca" htmlFor="gpsMarca">
              <Select
                value={marcaSelect}
                onValueChange={(v) => {
                  setTocado(true);
                  setMarcaSelect(v);
                }}
              >
                <SelectTrigger id="gpsMarca" className={SELECT_CLS}>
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
            </CampoFormulario>

            <CampoFormulario etiqueta="Modelo / Detalle" htmlFor="gps-modelo" icono={Cpu}>
              <Input
                id="gps-modelo"
                value={modeloDetalle}
                onChange={(e) => setModeloDetalle(e.target.value)}
                placeholder="Ej. TK-303G / FMB920"
                className={cn(CAMPO_CLS, CAMPO_CON_ICONO_CLS)}
                autoComplete="off"
              />
            </CampoFormulario>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <CampoFormulario etiqueta="Número de serie (S/N)" htmlFor="gps-serie" icono={Hash}>
              <Input
                id="gps-serie"
                value={numeroSerie}
                onChange={(e) => setNumeroSerie(e.target.value)}
                placeholder="Opcional"
                className={cn(CAMPO_CLS, CAMPO_CON_ICONO_CLS, "font-mono")}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
              />
            </CampoFormulario>

            <CampoFormulario etiqueta="Técnico / Responsable" htmlFor="gpsTecnico">
              <Select
                value={tecnicoId || "NINGUNO"}
                onValueChange={(v) => {
                  setTocado(true);
                  setTecnicoId(v === "NINGUNO" ? "" : v);
                }}
              >
                <SelectTrigger id="gpsTecnico" className={SELECT_CLS}>
                  <SelectValue placeholder="Sin asignar" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NINGUNO">Sin asignar</SelectItem>
                  {staff.map((u) => (
                    <SelectItem key={u.uid} value={u.uid}>
                      {u.nombre}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </CampoFormulario>
          </div>

          <SeccionFormulario
            titulo="Conectividad celular (SIM)"
            descripcion="Solo si el equipo lleva chip propio. Se elige de las líneas registradas para que un mismo chip no acabe en dos equipos."
          >
            <CampoFormulario
              etiqueta="Línea del equipo"
              htmlFor="gps-linea"
              ayuda={
                lineaElegida
                  ? `${lineaElegida.carrier}${lineaElegida.iccid ? ` · ICCID ${lineaElegida.iccid}` : ""}${
                      lineaElegida.costoMensual != null ? ` · ${formatMoneda(lineaElegida.costoMensual)} al mes` : ""
                    }`
                  : "Solo aparecen las líneas en stock, más la que ya trae este equipo."
              }
            >
              {/* Los dos renglones especiales viven anclados al final del panel. El regalo del
                  buscador: si tecleas un número que NO está y eliges «Registrar una línea nueva»,
                  ese número viaja ya puesto al formulario de la línea. */}
              <SelectorBuscable
                id="gps-linea"
                valor={simIdElegida}
                opciones={lineasDisponibles.map((l) => ({
                  valor: l.id,
                  etiqueta: formatearTelefono(l.numero),
                  detalle: l.carrier,
                }))}
                opcionesFijas={[
                  { valor: "NINGUNA", etiqueta: "Sin chip" },
                  { valor: "NUEVA", etiqueta: "＋ Registrar una línea nueva…" },
                ]}
                placeholder="Sin chip"
                textoVacio="Ninguna línea coincide."
                onCambio={(v, textoBuscado) => {
                  setTocado(true);
                  if (v === "NUEVA") {
                    setNumeroPrefill(textoBuscado);
                    setSimFormOpen(true);
                    return;
                  }
                  setSimIdElegida(v === "NINGUNA" ? "" : v);
                }}
                className={SELECT_CLS}
              />
            </CampoFormulario>

            {/* Equipos dados de alta ANTES de que existiera la colección de líneas: traen el chip
                escrito a mano en el propio documento. Se muestra tal cual y se ofrece convertirlo,
                que es lo mismo que hace el importador pero para un equipo suelto. */}
            {simHeredado && !simIdElegida && (
              <div className="flex flex-col gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300 sm:flex-row sm:items-center sm:justify-between">
                <span>
                  Este equipo trae el chip <span className="font-mono font-semibold">{simHeredado.numero}</span> escrito a
                  mano, de antes de que existieran las líneas. Conviértelo para poder darle seguimiento.
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 shrink-0 gap-1.5 text-xs"
                  disabled={convirtiendo}
                  onClick={() => void convertirSimHeredado()}
                >
                  {convirtiendo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Smartphone className="h-3.5 w-3.5" />}
                  Convertir en línea
                </Button>
              </div>
            )}
          </SeccionFormulario>

          {isEditing && !gps.vehiculoId && (
            <CampoFormulario etiqueta="Estatus del GPS" htmlFor="gpsEstatus">
              <Select
                value={estatus}
                onValueChange={(v) => {
                  setTocado(true);
                  setEstatus(v as EstatusGPS);
                }}
              >
                <SelectTrigger id="gpsEstatus" className={SELECT_CLS}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ESTATUS_OPTIONS.map((st) => (
                    <SelectItem key={st} value={st}>
                      {ESTATUS_GPS_LABELS[st]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </CampoFormulario>
          )}

          <PieFormulario>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={guardando}
              className="h-10 rounded-xl px-4 text-xs font-medium"
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={guardando} className="h-10 gap-2 rounded-xl px-5 text-xs font-semibold">
              {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {isEditing ? "Guardar cambios" : "Registrar GPS"}
            </Button>
          </PieFormulario>
        </form>
      </DialogContent>

      <SimFormDialog
        open={simFormOpen}
        onOpenChange={setSimFormOpen}
        linea={null}
        numeroInicial={numeroPrefill}
        onCreada={(id) => {
          // Queda elegida sola: es lo que se venía a hacer.
          setSimIdElegida(id);
          setTocado(true);
        }}
      />

      <CamaraEscaner
        abierto={camaraAbierta}
        onOpenChange={setCamaraAbierta}
        titulo="Escanear el IMEI"
        descripcion="Apunta al código de barras del equipo. Al leerlo se llena el campo y se cierra."
        onLeer={(codigo) => {
          setTocado(true);
          setImei(codigo);
          setCamaraAbierta(false);
        }}
      />

      <ConfirmarDescarte
        open={guarda.confirmandoDescarte}
        onOpenChange={guarda.setConfirmandoDescarte}
        onDescartar={guarda.descartar}
        que="los datos del equipo"
      />
    </Dialog>
  );
}
