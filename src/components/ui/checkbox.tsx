import * as React from "react";
import { Check } from "lucide-react";

import { cn } from "@/lib/utils";

export interface CheckboxProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "onChange"> {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}

/**
 * Checkbox propio sobre un <input type="checkbox"> nativo (accesible por teclado/lector de
 * pantalla sin nada extra) en vez de @radix-ui/react-checkbox — ese paquete no está instalado en
 * este proyecto, y algo tan simple como un checkbox no justifica agregar una dependencia npm
 * nueva. El check visual se dibuja con un ícono de lucide-react posicionado encima, mostrado con
 * el selector `peer` de Tailwind cuando el input está marcado.
 */
const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(({ className, checked, onCheckedChange, id, ...props }, ref) => (
  <span className="relative inline-flex h-4 w-4 shrink-0">
    <input
      ref={ref}
      id={id}
      type="checkbox"
      checked={checked}
      onChange={(e) => onCheckedChange(e.target.checked)}
      className={cn(
        "peer h-4 w-4 shrink-0 cursor-pointer appearance-none rounded-sm border border-primary shadow-sm checked:bg-primary",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
    <Check className="pointer-events-none absolute inset-0 h-4 w-4 text-primary-foreground opacity-0 peer-checked:opacity-100" />
  </span>
));
Checkbox.displayName = "Checkbox";

export { Checkbox };
