import type { ReactNode } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  titulo: string;
  /** Texto o JSX. Se renderiza dentro de DialogDescription, así que usar <span>, no <p>. */
  descripcion: ReactNode;
  /** Aviso destacado opcional (la caja ámbar/roja con ícono) — para la consecuencia irreversible. */
  aviso?: ReactNode;
  textoConfirmar?: string;
  textoCancelar?: string;
  /** true = acción destructiva: botón rojo y caja de aviso roja. */
  peligro?: boolean;
  /** Bloquea los botones y el cierre mientras la acción está en vuelo (evita el doble clic). */
  cargando?: boolean;
  onConfirmar: () => void;
  /** Ícono del encabezado. Por defecto un triángulo de advertencia. */
  icono?: ReactNode;
}

/**
 * Confirmación reutilizable para acciones que destruyen trabajo o mueven algo del mundo real.
 *
 * Existe porque el proyecto ya tenía cinco copias casi idénticas de este diálogo, cada una con su
 * propio estado y su propio handler (~350 líneas duplicadas), y aun así había acciones importantes
 * SIN ninguna confirmación: borrar una evidencia, vaciar un lote de escaneo, quitar un GPS de un
 * vehículo o desactivar a alguien. Los diálogos de borrado que ya existían se dejaron como estaban
 * —funcionan, y cambiarlos sería un refactor sin necesidad—; este componente es para lo que faltaba.
 *
 * `cargando` no es cosmético: además de mostrar el spinner, deshabilita el botón y bloquea el cierre,
 * que es lo que evita el doble clic en operaciones que no son idempotentes.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  titulo,
  descripcion,
  aviso,
  textoConfirmar = "Confirmar",
  textoCancelar = "Cancelar",
  peligro = false,
  cargando = false,
  onConfirmar,
  icono,
}: ConfirmDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(abierto) => {
        // Mientras la acción está en vuelo no se puede cerrar con ESC ni clic fuera: cerrar a media
        // escritura deja a la persona sin saber si se aplicó o no.
        if (!abierto && cargando) return;
        onOpenChange(abierto);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className={cn("flex items-center gap-2", peligro && "text-destructive")}>
            {icono ?? <AlertTriangle className="h-5 w-5" />}
            <span>{titulo}</span>
          </DialogTitle>
          <DialogDescription className="space-y-3 pt-2 text-left">
            <span className="block text-sm text-foreground">{descripcion}</span>
            {aviso && (
              <span
                className={cn(
                  "block rounded-lg border p-3 text-xs text-muted-foreground",
                  peligro ? "border-destructive/20 bg-destructive/5" : "border-amber-500/30 bg-amber-500/10",
                )}
              >
                {aviso}
              </span>
            )}
          </DialogDescription>
        </DialogHeader>

        <DialogFooter className="gap-2 pt-2 sm:gap-0">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={cargando}>
            {textoCancelar}
          </Button>
          <Button variant={peligro ? "destructive" : "default"} onClick={onConfirmar} disabled={cargando}>
            {cargando && <Loader2 className="h-4 w-4 animate-spin" />}
            {textoConfirmar}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
