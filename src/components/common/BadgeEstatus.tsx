import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** Los tres significados que tiene un estatus en esta app, sin importar de qué módulo venga. */
export type TonoEstatus = "activo" | "atencion" | "inactivo";

const VARIANTE = { activo: "success", atencion: "warning", inactivo: "secondary" } as const;
/** El punto usa tokens del sistema, no `emerald-500`/`amber-500` sueltos: así el día que cambie
 *  el verde de marca cambia en un solo lugar. */
const PUNTO: Record<TonoEstatus, string> = {
  activo: "bg-success-foreground/90",
  atencion: "bg-warning-foreground/90",
  inactivo: "bg-muted-foreground",
};

interface BadgeEstatusProps {
  texto: string;
  tono: TonoEstatus;
  /** Sin punto cuando el badge no representa un estado encendido/apagado. */
  conPunto?: boolean;
  className?: string;
}

/**
 * Badge de estatus, uno solo para toda la app.
 *
 * Antes había cinco maneras de pintar «Activo»: badge con punto dentro de un botón, lo mismo con
 * mapa de variantes, badge con punto animado, badge pelado, y texto plano. Se veían distintas
 * entre módulos sin que nadie lo hubiera decidido.
 */
export function BadgeEstatus({ texto, tono, conPunto = true, className }: BadgeEstatusProps) {
  return (
    <Badge variant={VARIANTE[tono]} className={cn("gap-1 text-[11px]", className)}>
      {conPunto && <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", PUNTO[tono])} />}
      <span>{texto}</span>
    </Badge>
  );
}
