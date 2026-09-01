import { useEffect, useMemo, useState } from "react";
import { ExternalLink, MessageCircle, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { CabeceraDialogo, CampoFormulario, CAMPO_CLS, SELECT_CLS } from "@/components/common/Formulario";
import { SelectorBuscable } from "@/components/common/SelectorBuscable";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { guardarPlantillasMensaje, obtenerPlantillasMensaje } from "@/services/plantillasMensajeService";
import { rellenarPlantilla } from "@/utils/plantillas";
import { mensajeErrorFirestore } from "@/utils/erroresFirestore";
import { formatearTelefono } from "@/utils/format";
import {
  MARCADORES_PLANTILLA,
  MAX_PLANTILLAS,
  PLANTILLAS_DE_FABRICA,
  type PlantillaMensaje,
} from "@/types/plantillaMensaje";
import type { Cliente, Vehiculo } from "@/types";

/**
 * El botón de WhatsApp deja de ser un enlace pelón (paso 43): abre este diálogo con las
 * plantillas del negocio ya RELLENADAS con los datos del cliente y de su unidad. El texto se
 * puede retocar antes de enviar, y las plantillas mismas se pueden personalizar y quedan
 * guardadas para todo el equipo (documento `configuracion/plantillas_whatsapp`; si no existe
 * o no se puede leer, mandan las tres de fábrica y el botón sigue sirviendo).
 */

interface MensajeWhatsAppDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cliente: Cliente;
  /** Las unidades del cliente, para rellenar {vehiculo}/{placas}. Puede venir vacío. */
  vehiculos: Vehiculo[];
  /** Cuando se abre desde el expediente de UN vehículo, esa es la unidad y no se pregunta. */
  vehiculoFijo?: Vehiculo | null;
}

export function MensajeWhatsAppDialog({ open, onOpenChange, cliente, vehiculos, vehiculoFijo }: MensajeWhatsAppDialogProps) {
  const [plantillas, setPlantillas] = useState<PlantillaMensaje[]>(PLANTILLAS_DE_FABRICA);
  const [plantillaId, setPlantillaId] = useState(PLANTILLAS_DE_FABRICA[0].id);
  const [vehiculoId, setVehiculoId] = useState("");
  const [texto, setTexto] = useState("");
  const [editando, setEditando] = useState(false);
  const [borrador, setBorrador] = useState<PlantillaMensaje[]>([]);
  const [guardando, setGuardando] = useState(false);

  const vehiculoElegido = vehiculoFijo ?? vehiculos.find((v) => v.id === vehiculoId) ?? null;
  const telefonoLimpio = (cliente.telefono ?? "").replace(/\D/g, "");
  const plantillaActual = plantillas.find((p) => p.id === plantillaId) ?? plantillas[0];

  // Al abrir: plantillas guardadas (o de fábrica), primera plantilla, primera unidad.
  useEffect(() => {
    if (!open) return;
    setEditando(false);
    setVehiculoId(vehiculoFijo?.id ?? vehiculos[0]?.id ?? "");
    let cancelado = false;
    void obtenerPlantillasMensaje().then(({ plantillas: vigentes }) => {
      if (cancelado) return;
      setPlantillas(vigentes);
      setPlantillaId(vigentes[0].id);
    });
    return () => {
      cancelado = true;
    };
    // `vehiculos` cambia de identidad en cada snapshot de la página; re-ejecutar por eso
    // pisaría lo que la persona ya eligió o escribió. Solo importa el momento de abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, vehiculoFijo?.id, cliente.id]);

  // El texto se rearma al cambiar de plantilla o de unidad. Editarlo a mano es libre; elegir
  // otra plantilla vuelve a partir de ella (es lo esperado: se está eligiendo qué decir).
  useEffect(() => {
    if (!open || !plantillaActual) return;
    setTexto(rellenarPlantilla(plantillaActual.cuerpo, cliente, vehiculoElegido));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, plantillaId, plantillas, vehiculoId, vehiculoFijo?.id, cliente.id]);

  const linkWhatsApp = useMemo(
    () => (telefonoLimpio ? `https://wa.me/52${telefonoLimpio}?text=${encodeURIComponent(texto.trim())}` : ""),
    [telefonoLimpio, texto],
  );

  function empezarEdicion() {
    setBorrador(plantillas.map((p) => ({ ...p })));
    setEditando(true);
  }

  function cambiarBorrador(i: number, campo: "titulo" | "cuerpo", valor: string) {
    setBorrador((prev) => prev.map((p, j) => (j === i ? { ...p, [campo]: valor } : p)));
  }

  async function guardarBorrador() {
    const limpias = borrador
      .map((p) => ({ ...p, titulo: p.titulo.trim(), cuerpo: p.cuerpo.trim() }))
      .filter((p) => p.titulo !== "" && p.cuerpo !== "");
    if (limpias.length === 0) {
      toast.error("Debe quedar al menos una plantilla con título y mensaje.");
      return;
    }
    setGuardando(true);
    try {
      await guardarPlantillasMensaje(limpias);
      setPlantillas(limpias);
      if (!limpias.some((p) => p.id === plantillaId)) setPlantillaId(limpias[0].id);
      setEditando(false);
      toast.success("Plantillas guardadas para todo el equipo.");
    } catch (error) {
      console.error(error);
      toast.error(mensajeErrorFirestore(error, "guardar las plantillas"));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[96vw] max-h-[96vh] overflow-y-auto rounded-2xl border-slate-200/90 p-6 shadow-2xl dark:border-slate-800 sm:max-w-xl sm:rounded-3xl sm:p-7">
        <CabeceraDialogo
          icono={MessageCircle}
          titulo="Mensaje de WhatsApp"
          descripcion={`Para ${cliente.nombreCompleto} · ${formatearTelefono(cliente.telefono)}`}
        />

        {!editando ? (
          <div className="space-y-4">
            {/* Las plantillas, como botones: se ve qué hay y se cambia con un toque. */}
            <div className="flex flex-wrap gap-2" role="group" aria-label="Plantillas">
              {plantillas.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPlantillaId(p.id)}
                  aria-pressed={p.id === plantillaActual?.id}
                  className={cn(
                    "rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors duration-rapida",
                    p.id === plantillaActual?.id
                      ? "border-primary/40 bg-primary/10 text-primary"
                      : "border-slate-200 text-muted-foreground hover:bg-accent dark:border-slate-800",
                  )}
                >
                  {p.titulo}
                </button>
              ))}
              <button
                type="button"
                onClick={empezarEdicion}
                className="flex items-center gap-1 rounded-full border border-dashed border-slate-300 px-3.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors duration-rapida hover:bg-accent dark:border-slate-700"
              >
                <Pencil className="h-3 w-3" />
                Personalizar
              </button>
            </div>

            {/* La unidad solo se pregunta cuando hay de dónde escoger. */}
            {!vehiculoFijo && vehiculos.length > 1 && (
              <CampoFormulario etiqueta="Unidad de la que se habla" htmlFor="mensaje-vehiculo">
                <SelectorBuscable
                  id="mensaje-vehiculo"
                  valor={vehiculoId}
                  opciones={vehiculos.map((v) => ({
                    valor: v.id,
                    etiqueta: v.placas,
                    detalle: `${v.marca} ${v.modelo}`,
                  }))}
                  placeholder="Elige la unidad"
                  textoVacio="Ninguna unidad coincide."
                  onCambio={setVehiculoId}
                  className={SELECT_CLS}
                />
              </CampoFormulario>
            )}
            {vehiculoElegido && (vehiculoFijo || vehiculos.length === 1) && (
              <p className="text-xs text-muted-foreground">
                Unidad: <span className="font-semibold text-foreground">{vehiculoElegido.placas}</span> —{" "}
                {vehiculoElegido.marca} {vehiculoElegido.modelo}
              </p>
            )}

            <CampoFormulario
              etiqueta="Mensaje"
              htmlFor="mensaje-texto"
              ayuda="Ya va rellenado con los datos; puedes retocarlo antes de enviar."
            >
              <Textarea
                id="mensaje-texto"
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                rows={5}
                className={cn(CAMPO_CLS, "resize-y")}
              />
            </CampoFormulario>

            <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 dark:border-slate-800 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="rounded-xl">
                Cancelar
              </Button>
              {/* Enlace de verdad (no window.open): funciona con clic central, teclado y móvil.
                  `disabled` no existe en un <a>, así que el estado sin teléfono/sin texto se
                  pinta como botón deshabilitado de verdad. */}
              {linkWhatsApp && texto.trim() !== "" ? (
                <Button asChild className="gap-2 rounded-xl">
                  <a id="abrir-whatsapp" href={linkWhatsApp} target="_blank" rel="noreferrer">
                    <ExternalLink className="h-4 w-4" />
                    Abrir en WhatsApp
                  </a>
                </Button>
              ) : (
                <Button disabled className="gap-2 rounded-xl">
                  <ExternalLink className="h-4 w-4" />
                  Abrir en WhatsApp
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground">
              Marcadores que se rellenan solos:{" "}
              <span className="font-mono text-[11px] text-foreground">{MARCADORES_PLANTILLA.join("  ")}</span>. Se
              guardan para todo el equipo.
            </p>

            {borrador.map((p, i) => (
              <div key={p.id} className="space-y-1.5 rounded-2xl border border-slate-200 p-3.5 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <Input
                    value={p.titulo}
                    onChange={(e) => cambiarBorrador(i, "titulo", e.target.value)}
                    placeholder="Título del botón"
                    aria-label={`Título de la plantilla ${i + 1}`}
                    className={cn(CAMPO_CLS, "h-9 flex-1 text-[13px] font-semibold")}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setBorrador((prev) => prev.filter((_, j) => j !== i))}
                    disabled={borrador.length <= 1}
                    aria-label={`Eliminar la plantilla ${p.titulo || i + 1}`}
                    className="h-9 w-9 shrink-0 text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                <Textarea
                  value={p.cuerpo}
                  onChange={(e) => cambiarBorrador(i, "cuerpo", e.target.value)}
                  rows={3}
                  placeholder="El mensaje, con marcadores {asi}"
                  aria-label={`Mensaje de la plantilla ${p.titulo || i + 1}`}
                  className={cn(CAMPO_CLS, "resize-y text-[13px]")}
                />
              </div>
            ))}

            {borrador.length < MAX_PLANTILLAS && (
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setBorrador((prev) => [...prev, { id: `p-${Date.now()}`, titulo: "", cuerpo: "" }])
                }
                className="gap-2 rounded-xl text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                Agregar plantilla
              </Button>
            )}

            <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 dark:border-slate-800 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={() => setEditando(false)} className="rounded-xl">
                Volver al mensaje
              </Button>
              <Button type="button" onClick={() => void guardarBorrador()} disabled={guardando} className="rounded-xl">
                {guardando ? "Guardando…" : "Guardar plantillas"}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
