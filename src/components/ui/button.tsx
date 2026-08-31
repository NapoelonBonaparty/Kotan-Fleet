import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        /* El botón que avanza la pantalla («Guardar», «Crear cliente», «Registrar GPS»). Lleva el
           resplandor verde y una barrita de luz sobre el borde superior: es el único que la trae,
           porque si brillaran todos no destacaría ninguno. Solo son sombras y un degradado —ni una
           dependencia nueva— y ni el fondo ni el texto cambian, así que el contraste medido en la
           fase 10 se mantiene tal cual. */
        default: [
          "relative bg-primary text-primary-foreground hover:bg-primary/90",
          "shadow-resplandor",
          "hover:shadow-resplandor-fuerte",
          "active:shadow-resplandor-hundido active:scale-[0.985]",
          "transition-[background-color,box-shadow,transform] duration-normal ease-kotan",
          "before:pointer-events-none before:absolute before:inset-x-3 before:top-px before:h-px",
          "before:bg-gradient-to-r before:from-transparent before:via-white/60 before:to-transparent",
        ].join(" "),
        destructive: "bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90",
        outline: "border border-input bg-background shadow-sm hover:bg-accent hover:text-accent-foreground",
        secondary: "bg-secondary text-secondary-foreground shadow-sm hover:bg-secondary/80",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 rounded-md px-3 text-xs",
        lg: "h-10 rounded-md px-8",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
