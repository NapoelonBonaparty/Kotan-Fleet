import * as React from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";

import { cn } from "@/lib/utils";

const Tabs = TabsPrimitive.Root;

/**
 * Lista de pestañas con la pastilla que **se desliza** de una a otra en vez de aparecer y
 * desaparecer de golpe.
 *
 * CÓMO, y por qué así: la pastilla es un `<span>` suelto, colocado con `transform`, y sus medidas
 * se escriben como variables CSS **directamente en el nodo**. Nada de estado de React: mover la
 * pastilla no vuelve a renderizar el árbol, así que cambiar de pestaña cuesta lo mismo que antes.
 * El deslizamiento es una transición de CSS, de modo que `prefers-reduced-motion` —que ya apaga las
 * transiciones en `index.css`— la deja instantánea sin que haya que preguntar nada aquí.
 *
 * Radix sigue mandando: él marca `data-state="active"`, él maneja flechas y foco. Aquí solo se mide.
 *
 * Si el JS no llegara a correr, `data-medida` nunca se pone y la regla de `index.css` no se activa:
 * la pestaña activa conserva su propio fondo y se sigue viendo cuál es. No hay estado sin indicador.
 */
const TabsList = React.forwardRef<React.ElementRef<typeof TabsPrimitive.List>, React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>>(
  ({ className, children, ...props }, ref) => {
    const lista = React.useRef<HTMLDivElement | null>(null);

    React.useLayoutEffect(() => {
      const nodo = lista.current;
      if (!nodo) return;

      const medir = () => {
        const activo = nodo.querySelector<HTMLElement>('[role="tab"][data-state="active"]');
        if (!activo) {
          delete nodo.dataset.medida;
          return;
        }
        // Diferencia de rectángulos y no `offsetLeft`: así da igual el relleno de la lista, el
        // borde, o que la lista esté desplazada horizontalmente (los expedientes la hacen scrollear).
        const rl = nodo.getBoundingClientRect();
        const ra = activo.getBoundingClientRect();
        nodo.style.setProperty("--pt-x", `${ra.left - rl.left + nodo.scrollLeft}px`);
        nodo.style.setProperty("--pt-y", `${ra.top - rl.top + nodo.scrollTop}px`);
        nodo.style.setProperty("--pt-w", `${ra.width}px`);
        nodo.style.setProperty("--pt-h", `${ra.height}px`);
        nodo.dataset.medida = "si";
      };

      medir();

      // `data-state` lo cambia Radix al elegir otra pestaña. `childList`/`characterData` cubren que
      // el texto crezca solo —«(1)» pasa a «(12)»— y el ancho de la pastilla deje de coincidir.
      const observadorDom = new MutationObserver(medir);
      observadorDom.observe(nodo, {
        attributes: true,
        attributeFilter: ["data-state"],
        subtree: true,
        childList: true,
        characterData: true,
      });

      // Y el tamaño cambia también al girar el teléfono o al pasar de una rejilla a otra en `sm:`.
      const observadorTamano = new ResizeObserver(medir);
      observadorTamano.observe(nodo);
      nodo.querySelectorAll('[role="tab"]').forEach((t) => observadorTamano.observe(t));

      return () => {
        observadorDom.disconnect();
        observadorTamano.disconnect();
      };
    }, []);

    return (
      <TabsPrimitive.List
        ref={(nodo) => {
          lista.current = nodo;
          if (typeof ref === "function") ref(nodo);
          else if (ref) ref.current = nodo;
        }}
        className={cn(
          "relative inline-flex h-9 items-center justify-center rounded-lg bg-muted p-1 text-muted-foreground",
          className,
        )}
        {...props}
      >
        <span
          aria-hidden="true"
          className="pastilla-pestana pointer-events-none absolute left-0 top-0 rounded-md bg-background shadow transition-[transform,width,height,opacity] duration-normal ease-kotan"
          style={{
            width: "var(--pt-w, 0px)",
            height: "var(--pt-h, 0px)",
            transform: "translate(var(--pt-x, 0px), var(--pt-y, 0px))",
          }}
        />
        {children}
      </TabsPrimitive.List>
    );
  },
);
TabsList.displayName = TabsPrimitive.List.displayName;

const TabsTrigger = React.forwardRef<React.ElementRef<typeof TabsPrimitive.Trigger>, React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>>(
  ({ className, ...props }, ref) => (
    <TabsPrimitive.Trigger
      ref={ref}
      // `relative z-10`: el texto y su ícono van por encima de la pastilla, que viaja por debajo.
      className={cn(
        "relative z-10 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1 text-sm font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow",
        className,
      )}
      {...props}
    />
  ),
);
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

const TabsContent = React.forwardRef<React.ElementRef<typeof TabsPrimitive.Content>, React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>>(
  ({ className, ...props }, ref) => (
    <TabsPrimitive.Content
      ref={ref}
      className={cn("mt-4 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2", className)}
      {...props}
    />
  ),
);
TabsContent.displayName = TabsPrimitive.Content.displayName;

export { Tabs, TabsList, TabsTrigger, TabsContent };
