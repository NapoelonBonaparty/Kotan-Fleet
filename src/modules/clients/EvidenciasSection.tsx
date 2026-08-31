import { useEffect, useRef, useState, type ComponentType } from "react";
import { ImageOff, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/context/AuthContext";
import { eliminarEvidencia, obtenerOriginalEvidencia, subirEvidencia, subscribeEvidencias } from "@/services/evidenciaService";
import { formatFechaHora } from "@/utils/format";
import type { Evidencia, TipoEvidencia } from "@/types";

export interface GrupoEvidencia {
  tipo: TipoEvidencia;
  etiqueta: string;
  /** Cualquier ícono de lucide-react (todos comparten la misma forma de props). */
  icono: ComponentType<{ className?: string }>;
}

interface EvidenciasSectionProps {
  /** Nombre de la colección Firestore del documento padre (usar COLLECTIONS.*). */
  parentCollection: string;
  parentId: string;
  /** Un grupo por cada tipo de evidencia que este formulario quiere mostrar (ej. INE + Vehículo, o Placa + Vehículo). */
  grupos: GrupoEvidencia[];
  titulo?: string;
  descripcion?: string;
}

/**
 * Galería de evidencias (genérica: se usa para clientes/{id}/evidencias y
 * vehiculos/{id}/evidencias) agrupada por tipo. Las imágenes se comprimen en el navegador y se
 * guardan como data URL en Firestore — no se usa Storage.
 *
 * La cuadrícula pinta MINIATURAS (192 px, ~10 KB); la imagen completa se pide solo al ampliar.
 * Antes esta suscripción bajaba la foto entera de cada evidencia para pintar cuadros de 64 px.
 */
export function EvidenciasSection({
  parentCollection,
  parentId,
  grupos,
  titulo = "Evidencias",
  descripcion = "Las fotos se comprimen automáticamente para guardarse en la base de datos (no se usa Storage).",
}: EvidenciasSectionProps) {
  const { firebaseUser } = useAuth();
  const [evidencias, setEvidencias] = useState<Evidencia[]>([]);
  const [subiendoTipo, setSubiendoTipo] = useState<TipoEvidencia | null>(null);
  const [ampliada, setAmpliada] = useState<{ evidencia: Evidencia; etiqueta: string } | null>(null);
  /** Imagen completa de la evidencia ampliada. La galería solo tiene la miniatura (ver
   *  types/evidencia.ts): el original se pide al abrir, que es cuando de verdad se ve. */
  const [originalAmpliada, setOriginalAmpliada] = useState<string | null>(null);
  const [cargandoOriginal, setCargandoOriginal] = useState(false);
  const [falloOriginal, setFalloOriginal] = useState(false);
  /** Borrar una evidencia es irreversible: la foto vive solo en Firestore, no hay papelera ni copia.
   *  Antes se iba con un clic en el overlay que cubre la miniatura entera — el mismo cuadro que uno
   *  pulsa para ampliarla. */
  const [evidenciaParaBorrar, setEvidenciaParaBorrar] = useState<Evidencia | null>(null);
  const [borrando, setBorrando] = useState(false);

  useEffect(() => {
    return subscribeEvidencias(parentCollection, parentId, setEvidencias, (error) => console.error(error));
  }, [parentCollection, parentId]);

  useEffect(() => {
    if (!ampliada) {
      setOriginalAmpliada(null);
      setFalloOriginal(false);
      return;
    }
    let vigente = true;
    setCargandoOriginal(true);
    setFalloOriginal(false);
    obtenerOriginalEvidencia(parentCollection, parentId, ampliada.evidencia)
      .then((url) => {
        if (!vigente) return;
        // Si no hay original (documento a medias), se cae a la miniatura: borrosa, pero se ve algo.
        setOriginalAmpliada(url ?? ampliada.evidencia.thumbDataUrl ?? null);
        setFalloOriginal(!url);
      })
      .catch((error) => {
        console.error(error);
        if (!vigente) return;
        setOriginalAmpliada(ampliada.evidencia.thumbDataUrl ?? null);
        setFalloOriginal(true);
      })
      .finally(() => {
        if (vigente) setCargandoOriginal(false);
      });
    return () => {
      vigente = false;
    };
  }, [ampliada, parentCollection, parentId]);

  async function subir(tipo: TipoEvidencia, file: File) {
    if (!file.type.startsWith("image/")) {
      toast.error("Solo se pueden subir imágenes.");
      return;
    }
    setSubiendoTipo(tipo);
    try {
      await subirEvidencia(parentCollection, parentId, file, tipo, { subidoPor: firebaseUser?.uid });
      toast.success("Evidencia guardada.");
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : "No se pudo guardar la evidencia.");
    } finally {
      setSubiendoTipo(null);
    }
  }

  async function handleEliminar(evidencia: Evidencia) {
    setBorrando(true);
    try {
      await eliminarEvidencia(parentCollection, parentId, evidencia.id);
      toast.success("Evidencia eliminada.");
      setEvidenciaParaBorrar(null);
    } catch (error) {
      console.error(error);
      toast.error("No se pudo eliminar la evidencia.");
    } finally {
      setBorrando(false);
    }
  }

  return (
    <div className="space-y-4 rounded-lg border bg-muted/20 p-4">
      <div>
        <p className="text-sm font-medium">{titulo}</p>
        <p className="text-xs text-muted-foreground">{descripcion}</p>
      </div>

      {grupos.map((grupo) => (
        <EvidenciaGrupo
          key={grupo.tipo}
          etiqueta={grupo.etiqueta}
          icono={grupo.icono}
          items={evidencias.filter((ev) => ev.tipo === grupo.tipo)}
          subiendo={subiendoTipo === grupo.tipo}
          onSubir={(file) => subir(grupo.tipo, file)}
          onEliminar={setEvidenciaParaBorrar}
          onVerAmpliada={(evidencia) => setAmpliada({ evidencia, etiqueta: grupo.etiqueta })}
        />
      ))}

      <Dialog open={!!ampliada} onOpenChange={(open) => !open && setAmpliada(null)}>
        <DialogContent className="max-w-2xl">
          {ampliada && (
            <>
              <DialogHeader>
                <DialogTitle>{ampliada.etiqueta}</DialogTitle>
                <DialogDescription>
                  {ampliada.evidencia.nombre ? `${ampliada.evidencia.nombre} · ` : ""}
                  Subida el {formatFechaHora(ampliada.evidencia.fechaSubida)}
                </DialogDescription>
              </DialogHeader>
              <div className="relative flex min-h-40 w-full items-center justify-center rounded-md border bg-muted/30">
                {originalAmpliada ? (
                  <img
                    src={originalAmpliada}
                    alt={ampliada.evidencia.nombre ?? ampliada.etiqueta}
                    className="max-h-[70vh] w-full rounded-md object-contain"
                  />
                ) : (
                  !cargandoOriginal && (
                    <div className="flex flex-col items-center gap-2 p-8 text-muted-foreground">
                      <ImageOff className="h-6 w-6" />
                      <span className="text-xs">No se pudo cargar la imagen.</span>
                    </div>
                  )
                )}
                {cargandoOriginal && (
                  <div className="absolute inset-0 flex items-center justify-center rounded-md bg-background/60">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  </div>
                )}
              </div>
              {falloOriginal && !cargandoOriginal && originalAmpliada && (
                <p className="text-xs text-muted-foreground">
                  Se está mostrando la miniatura: no se encontró la imagen en tamaño completo.
                </p>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!evidenciaParaBorrar}
        onOpenChange={(abierto) => !abierto && setEvidenciaParaBorrar(null)}
        peligro
        titulo="Eliminar evidencia"
        descripcion={
          <>
            Se va a borrar la foto{evidenciaParaBorrar?.nombre ? ` "${evidenciaParaBorrar.nombre}"` : ""} subida el{" "}
            {evidenciaParaBorrar ? formatFechaHora(evidenciaParaBorrar.fechaSubida) : ""}.
          </>
        }
        aviso="La imagen vive únicamente aquí: no hay papelera ni copia de respaldo. Si era la INE o la foto de la placa, habrá que volver a tomarla."
        textoConfirmar="Sí, eliminar"
        cargando={borrando}
        onConfirmar={() => evidenciaParaBorrar && void handleEliminar(evidenciaParaBorrar)}
      />
    </div>
  );
}

function EvidenciaGrupo({
  etiqueta,
  icono: Icono,
  items,
  subiendo,
  onSubir,
  onEliminar,
  onVerAmpliada,
}: {
  etiqueta: string;
  icono: ComponentType<{ className?: string }>;
  items: Evidencia[];
  subiendo: boolean;
  onSubir: (file: File) => void;
  onEliminar: (evidencia: Evidencia) => void;
  onVerAmpliada: (evidencia: Evidencia) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="space-y-2">
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Icono className="h-3.5 w-3.5" />
        {etiqueta}
      </p>
      <div className="flex flex-wrap gap-2">
        {items.map((evidencia) => (
          <div key={evidencia.id} className="relative h-16 w-16 overflow-hidden rounded-md border">
            <button
              type="button"
              onClick={() => onVerAmpliada(evidencia)}
              className="block h-full w-full"
              aria-label={`Ver ${evidencia.nombre ?? etiqueta} en grande`}
            >
              <img
                src={evidencia.thumbDataUrl ?? evidencia.dataUrl}
                alt={evidencia.nombre ?? etiqueta}
                loading="lazy"
                className="h-full w-full object-cover"
              />
            </button>
            {/* Antes este botón cubría la miniatura entera con `pointer-events-none` + `opacity-0`
                y solo aparecía al pasar el ratón: en celular no existía —no se podía borrar una
                foto mal tomada, ni enterarse de que se podía— y con teclado recibía foco y ENTER
                lo activaba estando invisible, o sea a una tecla de borrar sin ver nada. Ahora es
                una insignia chica, siempre visible, en una esquina; y de paso la miniatura vuelve
                a ser clicable en toda su superficie. */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEliminar(evidencia);
              }}
              aria-label={`Eliminar ${evidencia.nombre ?? etiqueta}`}
              className="absolute right-0.5 top-0.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white opacity-90 transition-colors hover:bg-destructive hover:opacity-100 focus-visible:bg-destructive focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={subiendo}
          className="flex h-16 w-16 flex-col items-center justify-center gap-1 rounded-md border border-dashed text-muted-foreground hover:bg-accent disabled:opacity-50"
        >
          {subiendo ? <Loader2 className="h-4 w-4 animate-spin" /> : <Icono className="h-4 w-4" />}
          <span className="text-[10px]">Subir</span>
        </button>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onSubir(file);
        }}
      />
    </div>
  );
}
