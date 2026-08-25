import { useCallback, useEffect, useRef, useState } from "react";

interface UseBarcodeScannerOptions {
  /** Se dispara con el código completo cuando se detecta un escaneo. */
  onScan: (code: string) => void;
  /** Activa o desactiva la escucha (ej. mientras un modal no relacionado está abierto). */
  enabled?: boolean;
  /** Milisegundos máximos entre teclas para considerarse "escaneo" (pistola) y no tecleo humano. */
  maxIntervalMs?: number;
  /** Longitud mínima del código para disparar onScan. */
  minLength?: number;
}

/**
 * Detecta lecturas de pistolas escáner USB/Bluetooth, que funcionan como teclado (HID):
 * escriben los caracteres del código a gran velocidad y terminan con Enter.
 *
 * Se distingue del tecleo humano por el intervalo entre pulsaciones: un humano típicamente
 * tarda 80ms+ entre teclas, mientras que una pistola envía el código completo en milisegundos.
 * Por eso escucha en window y no requiere que ningún campo tenga foco — es el complemento
 * del patrón "input con autofoco" (ver QuickScanBar) para casos donde no hay un campo dedicado
 * (ej. escanear un GPS para vincularlo sin tener que dar clic en un campo primero).
 */
export function useBarcodeScanner({ onScan, enabled = true, maxIntervalMs = 40, minLength = 4 }: UseBarcodeScannerOptions) {
  const bufferRef = useRef("");
  const lastKeyTimeRef = useRef(0);
  const [lastScan, setLastScan] = useState<string | null>(null);

  const reset = useCallback(() => {
    bufferRef.current = "";
  }, []);

  useEffect(() => {
    if (!enabled) return;

    function handleKeyDown(e: KeyboardEvent) {
      const now = Date.now();
      const elapsed = now - lastKeyTimeRef.current;
      lastKeyTimeRef.current = now;

      // Si pasó demasiado tiempo desde la última tecla, es tecleo humano: reinicia el buffer.
      if (elapsed > maxIntervalMs && bufferRef.current.length > 0) {
        bufferRef.current = "";
      }

      if (e.key === "Enter") {
        const code = bufferRef.current.trim();
        bufferRef.current = "";
        if (code.length >= minLength) {
          setLastScan(code);
          onScan(code);
        }
        return;
      }

      if (e.key.length === 1) {
        bufferRef.current += e.key;
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [enabled, maxIntervalMs, minLength, onScan]);

  return { lastScan, reset };
}
