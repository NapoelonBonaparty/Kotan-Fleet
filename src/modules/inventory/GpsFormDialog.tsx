import { useEffect, useRef, useState } from "react";
import { Barcode, Camera, ChevronDown, Cpu, Hash, Loader2, Plus, Radio, Save } from "lucide-react";
import { toast } from "sonner";

import { ConfirmarDescarte } from "@/components/common/ConfirmarDescarte";
import { CabeceraDialogo, CampoFormulario, CAMPO_CLS, CAMPO_CON_ICONO_CLS, SELECT_CLS } from "@/components/common/Formulario";
import { CamaraEscaner } from "@/components/scanner/CamaraEscaner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCierreSeguro } from "@/hooks/useCierreSeguro";
import { cn } from "@/lib/utils";
import { CampoLinea } from "@/modules/inventory/alta-gps/CampoLinea";
import { CapturaEtiqueta } from "@/modules/inventory/alta-gps/CapturaEtiqueta";
import { TandaRegistrada } from "@/modules/inventory/alta-gps/TandaRegistrada";
import { useGuardarGps } from "@/modules/inventory/alta-gps/useGuardarGps";
import { ESTATUS_EN_INVENTARIO } from "@/modules/inventory/estatusGps";
import { listarStaffActivo } from "@/services/usuarioService";
import { MARCAS_GPS, type DispositivoGps, type EstatusGPS, type Usuario } from "@/types";
import { playBeep } from "@/utils/beep";
import { hayCamaraDisponible } from "@/utils/camara";
import { quitarImeiColado } from "@/utils/lecturaPistola";

interface GpsFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  gps?: DispositivoGps | null;
}

const ESTATUS_OPTIONS: EstatusGPS[] = ["EN_STOCK", "EN_REPARACION", "BAJA_DEFECTUOSO", "EXTRAVIADO"];

/** «Coban TK303G» se guarda en un solo campo; aquí se separa en marca de la lista y modelo libre. */
function separarMarca(marcaModelo: string): { marca: string; modelo: string } {
  const marca = MARCAS_GPS.find((m) => marcaModelo.toLowerCase().startsWith(m.toLowerCase()));
  return marca ? { marca, modelo: marcaModelo.slice(marca.length).trim().replace(/^[-/:]\s*/, "") } : { marca: "Otro", modelo: marcaModelo };
}

/**
 * Alta y edición de un GPS. El alta sirve también para recibir una caja completa: «Guardar y
 * registrar otro» deja la marca y el modelo, limpia el IMEI y espera el siguiente disparo.
 */
export function GpsFormDialog({ open, onOpenChange, gps = null }: GpsFormDialogProps) {
  // Se monta al abrir: cada alta empieza limpia sin tener que vaciar campo por campo.
  return open ? <Formulario key={gps?.id ?? "nuevo"} gps={gps} onOpenChange={onOpenChange} /> : null;
}

function Formulario({ gps, onOpenChange }: { gps: DispositivoGps | null; onOpenChange: (open: boolean) => void }) {
  const inicial = separarMarca(gps?.marcaModelo ?? "Coban");
  const [imei, setImei] = useState(gps?.imei ?? "");
  const [marca, setMarca] = useState(inicial.marca);
  const [modelo, setModelo] = useState(inicial.modelo);
  const [numeroSerie, setNumeroSerie] = useState(gps?.numeroSerie ?? "");
  const [simId, setSimId] = useState(gps?.simId ?? "");
  const [estatus, setEstatus] = useState<EstatusGPS>(gps?.estatus ?? "EN_STOCK");
  const [tecnicoId, setTecnicoId] = useState(gps?.tecnicoResponsableId ?? "");
  const [staff, setStaff] = useState<Usuario[]>([]);
  const [camaraAbierta, setCamaraAbierta] = useState(false);
  const [lineaYaUsada, setLineaYaUsada] = useState(false);
  /** Lo que hay que decir junto al modelo cuando la pistola se adelanta. */
  const [avisoModelo, setAvisoModelo] = useState<string | null>(null);
  /** Cambia con cada equipo guardado, para que el aviso de la foto anterior no se quede. */
  const [vuelta, setVuelta] = useState(0);
  /** true en cuanto se escribe algo. `onInput` en el <form> cubre los campos de texto; los
   *  desplegables de Radix no emiten eventos nativos y se marcan a mano. */
  const [tocado, setTocado] = useState(false);
  const campoImei = useRef<HTMLInputElement>(null);
  const campoModelo = useRef<HTMLInputElement>(null);

  const { guardando, error, tanda, limpiarError, guardar, huboLecturaPerdida } = useGuardarGps(gps);
  const guarda = useCierreSeguro(tocado && !guardando, onOpenChange);

  useEffect(() => {
    listarStaffActivo().then(setStaff).catch(console.error);
  }, []);

  /** Manda al modelo sin guardar, con el sonido grave: quien dispara la pistola no ve la pantalla. */
  function pedirModelo(aviso: string) {
    playBeep(false);
    setAvisoModelo(aviso);
    campoModelo.current?.focus();
  }

  async function alGuardar(yOtro: boolean) {
    const sinImei = quitarImeiColado(modelo);
    if (sinImei !== null) {
      setModelo(sinImei);
      pedirModelo("Aquí se leyó un IMEI y se quitó: ese equipo NO se guardó. Revisa el modelo y sigue con el IMEI de arriba.");
      return;
    }
    const marcaModelo = marca === "Otro" ? modelo.trim() || "Otro" : `${marca} ${modelo.trim()}`.trim();
    const resultado = await guardar({ imei, marcaModelo, numeroSerie, simId, estatus, tecnicoId });
    if (resultado === "ocupado") return; // El segundo Enter de la pistola: el primero sigue guardando.
    const perdida = huboLecturaPerdida();
    if (perdida) toast.warning("Se leyó otro código mientras se guardaba el anterior, y no entró. Escanéalo otra vez.");
    if (resultado === "no") {
      playBeep(false);
      // Seleccionado, para que el siguiente disparo reemplace el código malo en vez de pegarse a él.
      campoImei.current?.focus();
      campoImei.current?.select();
      return;
    }
    if (!yOtro) {
      onOpenChange(false);
      return;
    }
    setImei("");
    setNumeroSerie("");
    setLineaYaUsada(!!simId);
    setSimId("");
    setVuelta((v) => v + 1);
    setTocado(false);
    campoImei.current?.focus();
    playBeep(!perdida);
  }

  const boton = "h-11 rounded-xl px-4 text-xs font-semibold sm:h-10";

  return (
    <Dialog open onOpenChange={guarda.alCambiarApertura}>
      <DialogContent
        className="max-h-pantalla w-[96vw] overflow-y-auto rounded-2xl border-slate-200/90 p-5 shadow-2xl dark:border-slate-800 sm:max-w-xl sm:rounded-3xl sm:p-7"
        onOpenAutoFocus={(evento) => {
          evento.preventDefault();
          campoImei.current?.focus();
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void alGuardar(!gps);
          }}
          onInput={() => setTocado(true)}
          className="space-y-4"
        >
          <CabeceraDialogo
            icono={Radio}
            titulo={gps ? "Editar GPS" : "Nuevo GPS"}
            descripcion={gps ? "Actualiza los datos del equipo o su línea." : "Entra al almacén, listo para instalarse."}
          />

          <div>
            <CampoFormulario etiqueta={gps ? "IMEI" : "IMEI · escanea con la pistola o escríbelo"} htmlFor="gps-imei" icono={Barcode} obligatorio error={error ?? undefined}>
              <div className="flex gap-2">
                <Input
                  ref={campoImei}
                  id="gps-imei"
                  value={imei}
                  // Mientras guarda, el campo no acepta otro código: se mezclaría con el que va subiendo.
                  readOnly={guardando}
                  aria-invalid={!!error}
                  aria-describedby={error ? "gps-imei-error" : undefined}
                  onChange={(e) => {
                    setImei(e.target.value);
                    limpiarError();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !gps && !modelo.trim() && tanda.length === 0) {
                      e.preventDefault();
                      pedirModelo("IMEI leído. Escribe el modelo y oprime Enter: ya se queda para los que siguen.");
                    }
                  }}
                  placeholder="15 dígitos"
                  className={cn(CAMPO_CLS, CAMPO_CON_ICONO_CLS, "flex-1 font-mono")}
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                />
                {hayCamaraDisponible() && (
                  <Button type="button" variant="outline" size="icon" disabled={guardando} onClick={() => setCamaraAbierta(true)} aria-label="Escanear el código con la cámara" title="Escanear con la cámara" className="h-11 w-11 shrink-0 rounded-xl sm:h-10 sm:w-10">
                    <Camera />
                  </Button>
                )}
              </div>
            </CampoFormulario>
            {/* REGLA: la foto solo toca campos VACÍOS — lo escrito a mano manda siempre. */}
            <CapturaEtiqueta
              key={vuelta}
              deshabilitado={guardando}
              onLeida={({ campos, origenImei }) => {
                const llenados: string[] = [];
                const poner = (valor: string | undefined, libre: boolean, fijar: (v: string) => void, nombre: string) => {
                  if (!valor || !libre) return;
                  fijar(valor);
                  llenados.push(nombre);
                };
                poner(campos.imei, !imei.trim(), setImei, origenImei === "codigo" ? "IMEI (del código)" : "IMEI");
                poner(campos.numeroSerie, !numeroSerie.trim(), setNumeroSerie, "número de serie");
                poner(campos.marca, marca === "Coban" && !modelo.trim(), setMarca, "marca");
                poner(campos.modelo, !modelo.trim(), setModelo, "modelo");
                if (llenados.length > 0) setTocado(true);
                return llenados;
              }}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <CampoFormulario etiqueta="Marca" htmlFor="gpsMarca">
              <Select
                value={marca}
                onValueChange={(v) => {
                  setTocado(true);
                  setMarca(v);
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
            <CampoFormulario etiqueta="Modelo" htmlFor="gps-modelo" icono={Cpu} ayuda={avisoModelo && <span className="font-medium text-foreground">{avisoModelo}</span>}>
              <Input
                ref={campoModelo}
                id="gps-modelo"
                value={modelo}
                onChange={(e) => {
                  setModelo(e.target.value);
                  if (e.target.value.trim() && avisoModelo && quitarImeiColado(e.target.value) === null) setAvisoModelo(null);
                }}
                placeholder="Ej. TK303G"
                className={cn(CAMPO_CLS, CAMPO_CON_ICONO_CLS)}
                autoComplete="off"
              />
            </CampoFormulario>
          </div>

          <CampoLinea
            gps={gps}
            valor={simId}
            lineaYaUsada={lineaYaUsada}
            onCambio={(id) => {
              setTocado(true);
              setSimId(id);
            }}
          />

          {gps && !gps.vehiculoId && (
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
                      {ESTATUS_EN_INVENTARIO[st]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </CampoFormulario>
          )}

          {/* Casi nunca se llenan: cerrados en el alta, abiertos si el equipo que se edita los trae. */}
          <details className="group rounded-xl border px-3.5" open={!!(gps?.numeroSerie || gps?.tecnicoResponsableId)}>
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-xs font-semibold text-muted-foreground sm:min-h-10 [&::-webkit-details-marker]:hidden">
              Más datos (opcional): número de serie y técnico
              <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
            </summary>
            <div className="grid gap-3 pb-3.5 pt-1 sm:grid-cols-2">
              <CampoFormulario etiqueta="Número de serie (S/N)" htmlFor="gps-serie" icono={Hash}>
                <Input
                  id="gps-serie"
                  value={numeroSerie}
                  onChange={(e) => setNumeroSerie(e.target.value)}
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
          </details>

          <TandaRegistrada equipos={tanda} />

          <div className="flex flex-col-reverse gap-2 border-t pt-3.5 sm:flex-row sm:justify-end">
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <Button type="button" variant="outline" onClick={() => (tanda.length > 0 ? guarda.alCambiarApertura(false) : onOpenChange(false))} disabled={guardando} className={cn(boton, gps && "col-span-2")}>
                {tanda.length > 0 ? "Terminar" : "Cancelar"}
              </Button>
              {!gps && (
                <Button type="button" variant="outline" disabled={guardando} onClick={() => void alGuardar(false)} className={boton}>
                  Guardar
                </Button>
              )}
            </div>
            <Button type="submit" disabled={guardando} className={boton}>
              {guardando ? <Loader2 className="animate-spin" /> : gps ? <Save /> : <Plus />}
              {guardando ? "Guardando…" : gps ? "Guardar cambios" : "Guardar y registrar otro"}
            </Button>
          </div>
        </form>
      </DialogContent>

      <CamaraEscaner
        abierto={camaraAbierta}
        onOpenChange={setCamaraAbierta}
        titulo="Escanear el IMEI"
        descripcion="Apunta al código de barras del equipo. Al leerlo se llena el campo y se cierra."
        onLeer={(codigo) => {
          setTocado(true);
          limpiarError();
          setImei(codigo);
          setCamaraAbierta(false);
        }}
      />

      <ConfirmarDescarte open={guarda.confirmandoDescarte} onOpenChange={guarda.setConfirmandoDescarte} onDescartar={guarda.descartar} que={tanda.length === 0 ? "lo que escribiste de este equipo" : `solo el equipo que dejaste a medias; ${tanda.length === 1 ? "el ya registrado se queda" : `los ${tanda.length} ya registrados se quedan`}`} />
    </Dialog>
  );
}
