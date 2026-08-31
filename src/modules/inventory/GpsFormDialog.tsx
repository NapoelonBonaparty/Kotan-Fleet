import { useEffect, useRef, useState } from "react";
import { Barcode, Camera, CheckCircle2, CreditCard, Cpu, Hash, Loader2, Radio, ScanLine, Save, Smartphone } from "lucide-react";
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
import { useCierreSeguro } from "@/hooks/useCierreSeguro";
import { isValidImei } from "@/utils/validators";
import { ESTATUS_GPS_LABELS, MARCAS_GPS, type DispositivoGps, type EstatusGPS, type SimCarrier, type Usuario } from "@/types";

interface GpsFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  gps?: DispositivoGps | null;
  onSuccess?: () => void;
}

const CARRIERS: SimCarrier[] = ["Telcel", "AT&T", "Movistar", "Otro"];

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
  const [simCardNumero, setSimCardNumero] = useState("");
  const [simCarrier, setSimCarrier] = useState<SimCarrier | "NINGUNO">("NINGUNO");
  const [simIccid, setSimIccid] = useState("");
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
      setSimCardNumero(gps.simCardNumero ?? "");
      setSimCarrier(gps.simCarrier ?? "NINGUNO");
      setSimIccid(gps.simIccid ?? "");
      setEstatus(gps.estatus);
      setTecnicoId(gps.tecnicoResponsableId ?? "");
    } else {
      setImei("");
      setMarcaSelect("Coban");
      setModeloDetalle("");
      setNumeroSerie("");
      setSimCardNumero("");
      setSimCarrier("NINGUNO");
      setSimIccid("");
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
          simCardNumero: simCardNumero.trim() || undefined,
          simCarrier: simCarrier !== "NINGUNO" ? simCarrier : undefined,
          simIccid: simIccid.trim() || undefined,
          estatus: gps.vehiculoId ? gps.estatus : estatus, // no cambiar estatus a mano si está instalado en auto
          tecnicoResponsableId: tecnicoId || null,
        });
        toast.success("Dispositivo GPS actualizado correctamente.");
      } else {
        await crearDispositivoGps({
          imei: cleanImei,
          marcaModelo: finalMarcaModelo,
          numeroSerie: numeroSerie.trim() || undefined,
          simCardNumero: simCardNumero.trim() || undefined,
          simCarrier: simCarrier !== "NINGUNO" ? simCarrier : undefined,
          simIccid: simIccid.trim() || undefined,
          estatus: "EN_STOCK",
          tecnicoResponsableId: tecnicoId || null,
        });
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

          <SeccionFormulario titulo="Conectividad celular (SIM)" descripcion="Solo si el equipo lleva chip propio.">
            <div className="grid gap-3 sm:grid-cols-2">
              <CampoFormulario etiqueta="Número de SIM (línea)" htmlFor="gps-sim" icono={Smartphone}>
                <Input
                  id="gps-sim"
                  type="tel"
                  inputMode="tel"
                  value={simCardNumero}
                  onChange={(e) => setSimCardNumero(e.target.value)}
                  placeholder="Ej. 9631234567"
                  className={cn(CAMPO_CLS, CAMPO_CON_ICONO_CLS)}
                  autoComplete="off"
                />
              </CampoFormulario>

              <CampoFormulario etiqueta="Compañía / Operador" htmlFor="simCarrier">
                <Select
                  value={simCarrier}
                  onValueChange={(v) => {
                    setTocado(true);
                    setSimCarrier(v as SimCarrier | "NINGUNO");
                  }}
                >
                  <SelectTrigger id="simCarrier" className={SELECT_CLS}>
                    <SelectValue placeholder="Sin operador" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NINGUNO">Sin asignar</SelectItem>
                    {CARRIERS.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </CampoFormulario>
            </div>

            <CampoFormulario
              etiqueta="ICCID del chip SIM"
              htmlFor="gps-iccid"
              icono={CreditCard}
              ayuda="Los 19 o 20 dígitos impresos en el chip."
            >
              <Input
                id="gps-iccid"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                value={simIccid}
                onChange={(e) => setSimIccid(e.target.value)}
                placeholder="Ej. 89520200000000000000"
                className={cn(CAMPO_CLS, CAMPO_CON_ICONO_CLS, "font-mono text-xs")}
              />
            </CampoFormulario>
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
