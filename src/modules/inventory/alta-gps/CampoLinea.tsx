import { Loader2, Smartphone } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { CampoFormulario, SELECT_CLS } from "@/components/common/Formulario";
import { SelectorBuscable } from "@/components/common/SelectorBuscable";
import { Button } from "@/components/ui/button";
import { SimFormDialog } from "@/modules/inventory/SimFormDialog";
import { crearLineaSim, subscribeLineasSim } from "@/services/simService";
import type { DispositivoGps, LineaSim } from "@/types";
import { mensajeErrorFirestore } from "@/utils/erroresFirestore";
import { formatearTelefono, formatMoneda } from "@/utils/format";

interface CampoLineaProps {
  /** El equipo que se edita, o null si es un alta. */
  gps: DispositivoGps | null;
  /** Línea elegida. "" = sin chip. */
  valor: string;
  onCambio: (simId: string) => void;
  /** En una tanda: la línea que se acaba de quedar en el equipo anterior. */
  lineaYaUsada?: boolean;
}

/** La línea celular del equipo. Se elige de las registradas para que un chip no acabe en dos equipos. */
export function CampoLinea({ gps, valor, onCambio, lineaYaUsada }: CampoLineaProps) {
  const [lineas, setLineas] = useState<LineaSim[]>([]);
  const [formAbierto, setFormAbierto] = useState(false);
  /** Lo tecleado en el buscador cuando no hubo coincidencias: viaja al alta para no escribirlo dos veces. */
  const [numeroPrefill, setNumeroPrefill] = useState("");
  const [convirtiendo, setConvirtiendo] = useState(false);

  useEffect(() => subscribeLineasSim(setLineas, console.error), []);

  /** Elegibles: las que están en stock, más la que este equipo ya trae puesta. */
  const disponibles = lineas.filter((l) => l.estatus === "EN_STOCK" || l.id === valor);
  const elegida = lineas.find((l) => l.id === valor);
  /** Chip escrito a mano en el propio GPS, de antes de que existiera la colección de líneas. */
  const heredado = gps && !gps.simId && gps.simCardNumero && !valor ? gps.simCardNumero : null;

  async function convertirHeredado() {
    if (!gps || !heredado) return;
    setConvirtiendo(true);
    try {
      onCambio(await crearLineaSim({ numero: heredado, iccid: gps.simIccid, carrier: gps.simCarrier ?? "Otro" }));
      toast.success("Línea creada. Se guardará junto con el equipo.");
    } catch (error) {
      console.error(error);
      toast.error(mensajeErrorFirestore(error, "convertir el chip en una línea"));
    } finally {
      setConvirtiendo(false);
    }
  }

  const ayuda = elegida
    ? [elegida.carrier, elegida.iccid && `ICCID ${elegida.iccid}`, elegida.costoMensual != null && `${formatMoneda(elegida.costoMensual)} al mes`].filter(Boolean).join(" · ")
    : lineaYaUsada
      ? "La línea se quedó en el equipo anterior: un chip va en un solo GPS. Elige otra si este también lleva."
      : "Solo aparecen las líneas que no están en otro equipo.";

  return (
    <div className="space-y-3">
      <CampoFormulario etiqueta="Línea SIM (opcional)" htmlFor="gps-linea" ayuda={ayuda}>
        <SelectorBuscable
          id="gps-linea"
          valor={valor}
          opciones={disponibles.map((l) => ({ valor: l.id, etiqueta: formatearTelefono(l.numero), detalle: l.carrier }))}
          opcionesFijas={[
            { valor: "NINGUNA", etiqueta: "Sin chip" },
            { valor: "NUEVA", etiqueta: "＋ Registrar una línea nueva…" },
          ]}
          placeholder="Sin chip"
          textoVacio="Ninguna línea coincide."
          onCambio={(v, textoBuscado) => {
            if (v === "NUEVA") {
              setNumeroPrefill(textoBuscado);
              setFormAbierto(true);
              return;
            }
            onCambio(v === "NINGUNA" ? "" : v);
          }}
          className={SELECT_CLS}
        />
      </CampoFormulario>

      {heredado && (
        <div className="flex flex-col gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300 sm:flex-row sm:items-center sm:justify-between">
          <span>
            Este equipo trae el chip <span className="font-mono font-semibold">{heredado}</span> escrito a mano, de antes de que
            existieran las líneas. Conviértelo para poder darle seguimiento.
          </span>
          <Button type="button" variant="outline" size="sm" className="shrink-0" disabled={convirtiendo} onClick={() => void convertirHeredado()}>
            {convirtiendo ? <Loader2 className="animate-spin" /> : <Smartphone />}
            Convertir en línea
          </Button>
        </div>
      )}

      {/* En React los eventos suben también por los portales: sin este alto, guardar la línea nueva
          enviaba de paso el formulario del GPS, que es quien contiene a este campo. */}
      <div className="contents" onSubmit={(e) => e.stopPropagation()} onInput={(e) => e.stopPropagation()}>
        <SimFormDialog open={formAbierto} onOpenChange={setFormAbierto} linea={null} numeroInicial={numeroPrefill} onCreada={onCambio} />
      </div>
    </div>
  );
}
