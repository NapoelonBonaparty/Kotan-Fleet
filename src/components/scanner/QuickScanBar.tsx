import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowRight, ScanLine } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

interface QuickScanBarProps {
  onScan: (code: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  autoFocus?: boolean;
}

/**
 * Campo de captura optimizado para pistola lectora (USB/BT) y teclado manual.
 * Mantiene foco al montar y tras cada escaneo, sin bloquear clics en otros componentes.
 */
export function QuickScanBar({
  onScan,
  placeholder = "Escanea o escribe el IMEI y presiona Enter…",
  disabled,
  className,
  autoFocus = true,
}: QuickScanBarProps) {
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (autoFocus && !disabled) {
      inputRef.current?.focus();
    }
  }, [autoFocus, disabled]);

  function submitCode() {
    const code = value.trim();
    if (code.length > 0) {
      onScan(code);
      setValue("");
      inputRef.current?.focus();
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      submitCode();
    }
  }

  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-lg border-2 border-dashed border-primary/40 bg-primary/5 px-3 py-2 transition-colors focus-within:border-primary focus-within:bg-primary/10",
        className,
      )}
    >
      <ScanLine className="h-5 w-5 shrink-0 text-primary animate-pulse" />
      <input
        ref={inputRef}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={handleKeyDown}
        disabled={disabled}
        placeholder={placeholder}
        className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed font-mono"
        autoComplete="off"
        inputMode="text"
      />
      {value.trim().length > 0 && (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="h-7 px-2 text-xs font-semibold gap-1"
          onClick={submitCode}
          disabled={disabled}
        >
          <span>Ingresar</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Button>
      )}
    </div>
  );
}

