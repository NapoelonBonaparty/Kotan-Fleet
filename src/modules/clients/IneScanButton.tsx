import { useRef, useState } from "react";
import { Loader2, ScanLine } from "lucide-react";
import { toast } from "sonner";

import { leerIneDesdeImagen, type LecturaIne } from "@/services/ineOcrService";
import { cn } from "@/lib/utils";

interface IneScanButtonProps {
  onDetectado: (lectura: LecturaIne) => void | Promise<void>;
  disabled?: boolean;
  className?: string;
  variant?: "solid-indigo" | "outline";
  showDescription?: boolean;
}

/**
 * Botón "Escanear INE" — se encarga de tomar/elegir la foto de la credencial, llamar a
 * ineOcrService y avisar al padre con el resultado. Con estilo moderno y vibrante inspirado
 * en el botón de la imagen de referencia.
 */
export function IneScanButton({
  onDetectado,
  disabled,
  className,
  variant = "solid-indigo",
  showDescription = false,
}: IneScanButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [escaneando, setEscaneando] = useState(false);

  async function manejarArchivo(file: File) {
    if (!file.type.startsWith("image/")) {
      toast.error("Solo se pueden escanear imágenes.");
      return;
    }
    setEscaneando(true);
    try {
      const lectura = await leerIneDesdeImagen(file);
      await onDetectado(lectura);
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : "No se pudo escanear la INE. Puedes capturar los datos a mano.");
    } finally {
      setEscaneando(false);
    }
  }

  return (
    <div className="inline-block">
      <button
        type="button"
        disabled={disabled || escaneando}
        onClick={() => inputRef.current?.click()}
        className={cn(
          "inline-flex items-center justify-center gap-2 font-semibold transition-all active:scale-[0.98] cursor-pointer disabled:opacity-50 disabled:pointer-events-none",
          variant === "solid-indigo"
            ? "bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-600/20 rounded-xl px-4 py-2.5 text-sm"
            : "border border-input bg-background hover:bg-accent hover:text-accent-foreground rounded-lg px-4 py-2 text-sm",
          className
        )}
      >
        {escaneando ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanLine className="h-4 w-4" />}
        <span>{escaneando ? "Leyendo INE…" : "Escanear INE"}</span>
      </button>

      {showDescription && (
        <p className="mt-1 text-xs text-muted-foreground">
          Lee la foto/nombre/domicilio/CURP de la credencial y los rellena abajo — siempre puedes corregirlos antes de guardar.
        </p>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void manejarArchivo(file);
        }}
      />
    </div>
  );
}

