import { useEffect, useRef, useState, type ComponentType } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/context/AuthContext";
import { eliminarEvidencia, subirEvidencia, subscribeEvidencias } from "@/services/evidenciaService";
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

  useEffect(() => {
    return subscribeEvidencias(parentCollection, parentId, setEvidencias, (error) => console.error(error));
  }, [parentCollection, parentId]);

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
    try {
      await eliminarEvidencia(parentCollection, parentId, evidencia.id);
    } catch (error) {
      console.error(error);
      toast.error("No se pudo eliminar la evidencia.");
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
          onEliminar={handleEliminar}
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
              <img
                src={ampliada.evidencia.dataUrl}
                alt={ampliada.evidencia.nombre ?? ampliada.etiqueta}
                className="max-h-[70vh] w-full rounded-md border object-contain"
              />
            </>
          )}
        </DialogContent>
      </Dialog>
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
          <div key={evidencia.id} className="group relative h-16 w-16 overflow-hidden rounded-md border">
            <button type="button" onClick={() => onVerAmpliada(evidencia)} className="block h-full w-full">
              <img src={evidencia.dataUrl} alt={evidencia.nombre ?? etiqueta} className="h-full w-full object-cover" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEliminar(evidencia);
              }}
              className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/60 text-white opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100"
            >
              <Trash2 className="h-4 w-4" />
              <span className="sr-only">Eliminar</span>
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
