import { useEffect, useState } from "react";
import { CreditCard, Loader2, Save, Smartphone } from "lucide-react";
import { toast } from "sonner";

import { propsInvalido } from "@/components/common/CampoError";
import { ConfirmarDescarte } from "@/components/common/ConfirmarDescarte";
import {
  CabeceraDialogo,
  CampoFormulario,
  CAMPO_CLS,
  CAMPO_CON_ICONO_CLS,
  CAMPO_ERROR_CLS,
  PieFormulario,
  SELECT_CLS,
} from "@/components/common/Formulario";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useCierreSeguro } from "@/hooks/useCierreSeguro";
import { useErroresCampo } from "@/hooks/useErroresCampo";
import { actualizarLineaSim, buscarLineasSimilares, crearLineaSim } from "@/services/simService";
import { mensajeErrorFirestore } from "@/utils/erroresFirestore";
import { soloDigitos } from "@/utils/format";
import { CARRIERS_SIM, type LineaSim, type SimCarrier } from "@/types";

interface SimFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null = alta; una LineaSim = edición. */
  linea: LineaSim | null;
  /** Se llama al crear una línea NUEVA, con su id. Lo usa el alta de GPS para elegirla sola. */
  onCreada?: (id: string) => void;
  onSaved?: () => void;
  /** Solo para alta: número ya tecleado en el buscador de líneas («no está → regístrala»),
   *  para no escribirlo dos veces. En edición se ignora. */
  numeroInicial?: string;
}

type Campo = "numero" | "iccid";

export function SimFormDialog({ open, onOpenChange, linea, onCreada, onSaved, numeroInicial }: SimFormDialogProps) {
  const esEdicion = !!linea;
  const [numero, setNumero] = useState("");
  const [iccid, setIccid] = useState("");
  const [carrier, setCarrier] = useState<SimCarrier>("Telcel");
  const [costoMensual, setCostoMensual] = useState("");
  const [notas, setNotas] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [tocado, setTocado] = useState(false);
  const { errores, mostrar, limpiar, limpiarTodos } = useErroresCampo<Campo>();

  useEffect(() => {
    if (!open) return;
    setTocado(false);
    limpiarTodos();
    setNumero(linea?.numero ?? numeroInicial ?? "");
    setIccid(linea?.iccid ?? "");
    setCarrier(linea?.carrier ?? "Telcel");
    setCostoMensual(linea?.costoMensual != null ? String(linea.costoMensual) : "");
    setNotas(linea?.notas ?? "");
  }, [open, linea, numeroInicial, limpiarTodos]);

  const guarda = useCierreSeguro(tocado && !guardando, onOpenChange);

  async function handleGuardar(e: React.FormEvent) {
    e.preventDefault();
    const err: Partial<Record<Campo, string>> = {};
    const numeroLimpio = soloDigitos(numero);
    const iccidLimpio = soloDigitos(iccid);
    if (!numeroLimpio) err.numero = "Escribe el número de la línea.";
    else if (numeroLimpio.length < 10) err.numero = "Un número mexicano lleva 10 dígitos.";
    if (iccidLimpio && (iccidLimpio.length < 18 || iccidLimpio.length > 22)) {
      err.iccid = "El ICCID son los 19 o 20 dígitos impresos en el chip.";
    }
    if (Object.keys(err).length > 0) {
      mostrar(err);
      return;
    }

    setGuardando(true);
    try {
      // Nada impedía capturar el mismo chip en dos equipos, y entonces dos rastreadores "tenían"
      // la misma línea. Aquí sí se revisa, y se dice cuál es la que ya existe.
      const parecidas = await buscarLineasSimilares({ numero: numeroLimpio, iccid: iccidLimpio }, linea?.id);
      if (parecidas.length > 0) {
        const otra = parecidas[0];
        mostrar({
          [otra.numero === numeroLimpio ? "numero" : "iccid"]:
            `Ya existe una línea con ese dato (${otra.numero}, ${otra.carrier}).`,
        } as Partial<Record<Campo, string>>);
        return;
      }

      const datos = {
        numero: numeroLimpio,
        iccid: iccidLimpio || undefined,
        carrier,
        costoMensual: costoMensual ? Number(costoMensual) : undefined,
        notas: notas.trim() || undefined,
      };

      if (linea) {
        await actualizarLineaSim(linea.id, datos);
        toast.success("Línea actualizada.");
      } else {
        const nuevoId = await crearLineaSim(datos);
        toast.success("Línea dada de alta.");
        onCreada?.(nuevoId);
      }
      onOpenChange(false);
      onSaved?.();
    } catch (error) {
      console.error(error);
      toast.error(mensajeErrorFirestore(error, "guardar la línea"));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={guarda.alCambiarApertura}>
      <DialogContent
        className="w-[96vw] max-h-[96vh] overflow-y-auto rounded-2xl border-slate-200/90 p-6 shadow-2xl dark:border-slate-800 sm:max-w-lg sm:rounded-3xl sm:p-7"
        onOpenAutoFocus={(evento) => {
          evento.preventDefault();
          document.getElementById("sim-numero")?.focus();
        }}
      >
        <form onSubmit={handleGuardar} onInput={() => setTocado(true)} className="space-y-4" noValidate>
          <CabeceraDialogo
            icono={Smartphone}
            titulo={esEdicion ? "Editar línea SIM" : "Nueva línea SIM"}
            descripcion={
              esEdicion
                ? "El equipo donde está puesta se cambia desde la lista, no aquí."
                : "El chip que va dentro del rastreador. Entra a stock, listo para asignarse."
            }
          />

          <CampoFormulario
            etiqueta="Número de la línea"
            htmlFor="sim-numero"
            icono={Smartphone}
            obligatorio
            error={errores.numero}
          >
            <Input
              id="sim-numero"
              type="tel"
              inputMode="tel"
              value={numero}
              onChange={(e) => {
                limpiar("numero");
                setNumero(e.target.value);
              }}
              placeholder="Ej. 9631234567"
              autoComplete="off"
              className={cn(CAMPO_CLS, CAMPO_CON_ICONO_CLS, errores.numero && CAMPO_ERROR_CLS)}
              {...propsInvalido("numero", errores.numero)}
            />
          </CampoFormulario>

          <CampoFormulario
            etiqueta="ICCID del chip"
            htmlFor="sim-iccid"
            icono={CreditCard}
            error={errores.iccid}
            ayuda="Los 19 o 20 dígitos impresos en el plástico. Opcional, pero es lo que identifica el chip físico."
          >
            <Input
              id="sim-iccid"
              inputMode="numeric"
              value={iccid}
              onChange={(e) => {
                limpiar("iccid");
                setIccid(e.target.value);
              }}
              placeholder="Ej. 89520200000000000000"
              autoComplete="off"
              className={cn(CAMPO_CLS, CAMPO_CON_ICONO_CLS, "font-mono text-xs", errores.iccid && CAMPO_ERROR_CLS)}
              {...propsInvalido("iccid", errores.iccid)}
            />
          </CampoFormulario>

          <div className="grid gap-3 sm:grid-cols-2">
            <CampoFormulario etiqueta="Compañía" htmlFor="sim-carrier">
              <Select
                value={carrier}
                onValueChange={(v) => {
                  setTocado(true);
                  setCarrier(v as SimCarrier);
                }}
              >
                <SelectTrigger id="sim-carrier" className={SELECT_CLS}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CARRIERS_SIM.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </CampoFormulario>

            <CampoFormulario
              etiqueta="Costo mensual"
              htmlFor="sim-costo"
              ayuda="Lo que permite sumar el gasto de telefonía."
            >
              <Input
                id="sim-costo"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                value={costoMensual}
                onChange={(e) => setCostoMensual(e.target.value)}
                placeholder="Opcional"
                className={CAMPO_CLS}
              />
            </CampoFormulario>
          </div>

          <CampoFormulario etiqueta="Notas" htmlFor="sim-notas">
            <Textarea
              id="sim-notas"
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              rows={2}
              placeholder="Ej. Plan de datos 500 MB, contrato hasta marzo"
              autoComplete="off"
              className={CAMPO_CLS}
            />
          </CampoFormulario>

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
              {esEdicion ? "Guardar cambios" : "Dar de alta"}
            </Button>
          </PieFormulario>
        </form>
      </DialogContent>

      <ConfirmarDescarte
        open={guarda.confirmandoDescarte}
        onOpenChange={guarda.setConfirmandoDescarte}
        onDescartar={guarda.descartar}
        que="los datos de la línea"
      />
    </Dialog>
  );
}
