import { useRef, useState } from "react";
import { Loader2, ScanLine } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { leerIneDesdeImagen, type LecturaIne } from "@/services/ineOcrService";

interface IneScanButtonProps {
  onDetectado: (lectura: LecturaIne) => void | Promise<void>;
  disabled?: boolean;
}

/**
 * Botón "Escanear INE (autocompletar)" — solo se encarga de tomar/elegir la foto, llamar a
 * ineOcrService y avisar al padre con el resultado. No decide qué hacer con los campos detectados
 * ni dónde guardar la foto — eso lo maneja quien lo use (ver ClientFormDialog.tsx), igual que
 * EvidenciasSection tampoco decide nada por su cuenta, solo sube lo que se le pide.
 */
export function IneScanButton({ onDetectado, disabled }: IneScanButtonProps) {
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
    <div>
      <Button
        type="button"
        variant="outline"
        className="w-full"
        disabled={disabled || escaneando}
        onClick={() => inputRef.current?.click()}
      >
        {escaneando ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanLine className="h-4 w-4" />}
        {escaneando ? "Leyendo INE…" : "Escanear INE (autocompletar)"}
      </Button>
      <p className="mt-1 text-xs text-muted-foreground">
        Lee la foto/nombre/domicilio/CURP de la credencial y los rellena abajo — siempre puedes corregirlos antes de guardar.
      </p>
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
