import { CheckCircle2, Loader2, ScanLine } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { leerEtiquetaGps } from "@/services/gpsLabelOcrService";

type LecturaEtiqueta = Awaited<ReturnType<typeof leerEtiquetaGps>>;

/**
 * Una foto de la etiqueta que llena lo que pueda. Qué campos se llenan lo decide el formulario
 * (`onLeida` devuelve los que sí tocó), porque lo escrito a mano siempre manda.
 */
export function CapturaEtiqueta({ deshabilitado, onLeida }: { deshabilitado?: boolean; onLeida: (lectura: LecturaEtiqueta) => string[] }) {
  const archivo = useRef<HTMLInputElement>(null);
  const [leyendo, setLeyendo] = useState(false);
  /** Qué acaba de llenar la foto, para que se revise antes de guardar. */
  const [llenados, setLlenados] = useState<string[]>([]);

  async function leer(file: File) {
    setLeyendo(true);
    setLlenados([]);
    try {
      const campos = onLeida(await leerEtiquetaGps(file));
      if (campos.length === 0) toast.error("No pude leer datos nuevos de esa foto. Acerca más la etiqueta o captúralos a mano.");
      setLlenados(campos);
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : "No se pudo leer la etiqueta. Puedes capturar los datos a mano.");
    } finally {
      setLeyendo(false);
    }
  }

  return (
    <div className="space-y-2">
      <Button type="button" variant="ghost" size="sm" disabled={leyendo || deshabilitado} onClick={() => archivo.current?.click()} className="-ml-2 h-10 px-2 text-primary sm:h-8">
        {leyendo ? <Loader2 className="animate-spin" /> : <ScanLine />}
        {leyendo ? "Leyendo la etiqueta…" : "O llenar todo con una foto de la etiqueta"}
      </Button>
      {/* `capture="environment"` hace que el celular abra directo la cámara trasera. */}
      <input
        ref={archivo}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void leer(file);
        }}
      />
      {llenados.length > 0 && (
        <p role="status" className="flex items-start gap-2 rounded-xl border border-primary/25 bg-primary/5 px-3.5 py-2 text-xs font-medium text-primary">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          Etiqueta leída: se llenó {llenados.join(", ")}. Revisa los datos antes de guardar.
        </p>
      )}
    </div>
  );
}
