import { useEffect, useState } from "react";
import { Camera, Loader2, Radio, Save } from "lucide-react";
import { toast } from "sonner";

import { ConfirmarDescarte } from "@/components/common/ConfirmarDescarte";
import { CamaraEscaner } from "@/components/scanner/CamaraEscaner";
import { hayCamaraDisponible } from "@/utils/camara";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Radio className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle>{isEditing ? "Editar Dispositivo GPS" : "Registrar Nuevo GPS"}</DialogTitle>
              <DialogDescription>
                {isEditing ? "Actualiza los datos técnicos o de SIM del rastreador." : "Ingreso individual al inventario general."}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleGuardar} onInput={() => setTocado(true)} className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label htmlFor="gps-imei" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              IMEI / Identificador del GPS <span className="text-destructive">*</span>
            </Label>
            <div className="flex gap-2">
              <Input
                id="gps-imei"
                value={imei}
                onChange={(e) => setImei(e.target.value)}
                placeholder="Ej. 865123045678901 o serie"
                className="flex-1 font-mono"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                required
                autoFocus
              />
              {/* Dar de alta un equipo suelto también pasa en campo, no solo en el mostrador. */}
              {hayCamaraDisponible() && (
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="shrink-0"
                  onClick={() => setCamaraAbierta(true)}
                  aria-label="Escanear el IMEI con la cámara"
                  title="Escanear con la cámara"
                >
                  <Camera className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="gpsMarca" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Marca
              </Label>
              <Select value={marcaSelect} onValueChange={(v) => { setTocado(true); setMarcaSelect(v); }}>
                <SelectTrigger id="gpsMarca">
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
              <Label htmlFor="gps-modelo" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Modelo / Detalle
              </Label>
              <Input
                id="gps-modelo"
                value={modeloDetalle}
                onChange={(e) => setModeloDetalle(e.target.value)}
                placeholder="Ej. TK-303G / FMB920"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="gps-serie" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Número de Serie (S/N)
              </Label>
              <Input
                id="gps-serie"
                value={numeroSerie}
                onChange={(e) => setNumeroSerie(e.target.value)}
                placeholder="Opcional"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="gpsTecnico" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Técnico / Responsable
              </Label>
              <Select value={tecnicoId || "NINGUNO"} onValueChange={(v) => { setTocado(true); setTecnicoId(v === "NINGUNO" ? "" : v); }}>
                <SelectTrigger id="gpsTecnico">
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
            </div>
          </div>

          {/* Sección de Conectividad SIM */}
          <div className="rounded-lg border bg-muted/30 p-3 space-y-3">
            <p className="text-xs font-bold text-foreground">Conectividad celular (SIM Card)</p>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="gps-sim" className="text-xs font-semibold text-muted-foreground">
                  Número de SIM (Línea)
                </Label>
                <Input
                  id="gps-sim"
                  type="tel"
                  inputMode="tel"
                  value={simCardNumero}
                  onChange={(e) => setSimCardNumero(e.target.value)}
                  placeholder="Ej. 9631234567"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="simCarrier" className="text-xs font-semibold text-muted-foreground">
                  Compañía / Operador
                </Label>
                <Select value={simCarrier} onValueChange={(v) => { setTocado(true); setSimCarrier(v as SimCarrier | "NINGUNO"); }}>
                  <SelectTrigger id="simCarrier">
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
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="gps-iccid" className="text-xs font-semibold text-muted-foreground">
                ICCID del chip SIM
              </Label>
              <Input
                id="gps-iccid"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                value={simIccid}
                onChange={(e) => setSimIccid(e.target.value)}
                placeholder="Ej. 89520200000000000000"
                className="font-mono text-xs"
              />
            </div>
          </div>

          {isEditing && !gps.vehiculoId && (
            <div className="space-y-1.5">
              <Label htmlFor="gpsEstatus" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Estatus del GPS
              </Label>
              <Select value={estatus} onValueChange={(v) => { setTocado(true); setEstatus(v as EstatusGPS); }}>
                <SelectTrigger id="gpsEstatus">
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
            </div>
          )}

          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={guardando}>
              Cancelar
            </Button>
            <Button type="submit" disabled={guardando}>
              {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {isEditing ? "Guardar cambios" : "Registrar GPS"}
            </Button>
          </DialogFooter>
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
