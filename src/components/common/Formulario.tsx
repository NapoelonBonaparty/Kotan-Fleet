import type { ComponentType, ReactNode } from "react";
import { RotateCcw } from "lucide-react";

import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/**
 * Las piezas con las que se arma cualquier formulario de la app.
 *
 * De dónde salen: el alta de clientes se rediseñó en el paso 12 y quedó mucho mejor que el resto —
 * cabecera con insignia, etiquetas en versalitas, campos con ícono a la izquierda, secciones
 * agrupadas y un pie con «Limpiar formulario»— pero todo eso vivía **dentro de ese archivo**. Los
 * otros ocho diálogos seguían con el aspecto del andamiaje. Aquí está esa receta, una sola vez, para
 * que todos se vean igual y para que el día que cambie el criterio cambie en un lugar.
 *
 * Nada de esto valida ni guarda: es presentación. Los errores por campo siguen siendo los de la
 * fase 7 (`useErroresCampo` + `propsInvalido`).
 */

/** Aspecto de un control de formulario. La ALTURA no se fija aquí: vive en input.tsx / select.tsx. */
export const CAMPO_CLS =
  "rounded-xl text-[13.5px] shadow-none border-slate-200 dark:border-slate-800 transition-all duration-normal " +
  "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:border-primary";

/** Cuando el campo lleva ícono a la izquierda hay que dejarle lugar. */
export const CAMPO_CON_ICONO_CLS = "pl-10";

/** Un campo con error se marca también en el borde, no solo con el mensaje (no depender del color solo). */
export const CAMPO_ERROR_CLS = "border-destructive focus-visible:ring-destructive focus-visible:border-destructive";

/** Igual que CAMPO_CLS pero para SelectTrigger, que no acepta el mismo juego de clases de foco. */
export const SELECT_CLS =
  "rounded-xl text-[13.5px] shadow-none border-slate-200 dark:border-slate-800 transition-all duration-normal";

interface CabeceraDialogoProps {
  icono: ComponentType<{ className?: string }>;
  titulo: string;
  descripcion?: ReactNode;
  /** Acción destacada a la derecha del título (ej. «Escanear INE»). */
  accion?: ReactNode;
}

/** Cabecera con insignia, título, descripción y una acción opcional a la derecha. */
export function CabeceraDialogo({ icono: Icono, titulo, descripcion, accion }: CabeceraDialogoProps) {
  return (
    <div className="flex flex-col gap-3 border-b border-slate-100 pb-3.5 dark:border-slate-800 sm:flex-row sm:items-start sm:justify-between">
      {/* pr en móvil: la ✕ del diálogo mide 44px y se monta encima del título si no. */}
      <div className="flex items-center gap-3.5 pr-9 sm:pr-0">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary shadow-xs">
          <Icono className="h-5 w-5" />
        </div>
        <DialogHeader className="min-w-0 space-y-0.5 text-left">
          <DialogTitle className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-xl">
            {titulo}
          </DialogTitle>
          {descripcion && (
            <DialogDescription className="text-xs text-slate-500 dark:text-slate-400 sm:text-sm">
              {descripcion}
            </DialogDescription>
          )}
        </DialogHeader>
      </div>
      {/* En móvil la acción baja a su propio renglón: al lado del título los dos quedaban
          ilegibles. En sm+ vuelve a la derecha, con pr para no quedar debajo de la ✕. */}
      {accion && <div className="flex min-w-0 items-center gap-2 sm:pr-6">{accion}</div>}
    </div>
  );
}

interface CampoFormularioProps {
  etiqueta: string;
  /** id del control que va dentro. Es lo que empareja la etiqueta con su campo. */
  htmlFor: string;
  icono?: ComponentType<{ className?: string }>;
  obligatorio?: boolean;
  error?: string;
  /** Texto chico bajo el campo: una pista, no un error. */
  ayuda?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** Campo con etiqueta en versalitas, ícono opcional a la izquierda y su mensaje de error. */
export function CampoFormulario({
  etiqueta,
  htmlFor,
  icono: Icono,
  obligatorio,
  error,
  ayuda,
  className,
  children,
}: CampoFormularioProps) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label
        htmlFor={htmlFor}
        className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
      >
        {etiqueta}
        {obligatorio && <span className="ml-0.5 text-destructive">*</span>}
      </label>
      {/* El hueco para el ícono se aplica desde aquí y no campo por campo, para que nadie se
          olvide y deje el texto encima del ícono. `space-y-1.5` es por si el campo trae, además
          del control, un texto explicativo debajo. */}
      <div className={cn("relative space-y-1.5", Icono && "campo-con-icono")}>
        {Icono && (
          <Icono className="pointer-events-none absolute left-3.5 top-[22px] z-10 h-4 w-4 -translate-y-1/2 text-slate-400 sm:top-5" />
        )}
        {children}
      </div>
      {/* El id lo consume `aria-describedby` del control (ver `propsInvalido`). Si fuera un párrafo
          suelto, para un lector de pantalla el campo estaría "bien" y el mensaje sería texto huérfano. */}
      {error ? (
        <p
          id={`${htmlFor}-error`}
          role="alert"
          className="animate-in fade-in slide-in-from-top-1 text-[11px] font-medium text-destructive ease-out"
        >
          {error}
        </p>
      ) : (
        ayuda && <p className="text-[11px] text-muted-foreground">{ayuda}</p>
      )}
    </div>
  );
}

interface SeccionFormularioProps {
  titulo: string;
  descripcion?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** Grupo de campos relacionados, en una tarjeta con fondo tenue. */
export function SeccionFormulario({ titulo, descripcion, className, children }: SeccionFormularioProps) {
  return (
    <fieldset
      className={cn(
        "space-y-3 rounded-2xl border border-slate-200/90 bg-slate-50/50 px-4 pb-4 pt-2 dark:border-slate-800 dark:bg-slate-900/30 sm:px-5 sm:pb-5",
        className,
      )}
    >
      <legend className="px-1 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
        {titulo}
      </legend>
      {descripcion && <p className="text-[11px] text-muted-foreground">{descripcion}</p>}
      {children}
    </fieldset>
  );
}

interface PieFormularioProps {
  /** Botón secundario a la izquierda del todo (ej. «Limpiar formulario»). */
  onLimpiar?: () => void;
  limpiarTexto?: string;
  deshabilitado?: boolean;
  /** Cancelar y Guardar. */
  children: ReactNode;
}

/** Pie de acciones: lo destructivo/neutro a la izquierda, lo que avanza a la derecha. */
export function PieFormulario({ onLimpiar, limpiarTexto = "Limpiar formulario", deshabilitado, children }: PieFormularioProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5 dark:border-slate-800/80">
      {onLimpiar ? (
        <button
          type="button"
          onClick={onLimpiar}
          disabled={deshabilitado}
          className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 shadow-xs transition-all hover:bg-slate-50 active:scale-[0.98] disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <RotateCcw className="h-4 w-4 text-slate-400" />
          <span>{limpiarTexto}</span>
        </button>
      ) : (
        <span />
      )}
      <div className="flex items-center justify-end gap-2.5">{children}</div>
    </div>
  );
}
