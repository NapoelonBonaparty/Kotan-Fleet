import tailwindcssAnimate from "tailwindcss-animate";

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    container: {
      center: true,
      padding: "1.5rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        /* Verde KOTAN exacto (#00C04B). Decorativo: halos, bordes, el logo. Para texto o fondo
           de botón se usa `primary`, que es el mismo tono con contraste suficiente. */
        brand: "hsl(var(--brand))",
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        success: {
          DEFAULT: "hsl(var(--success))",
          foreground: "hsl(var(--success-foreground))",
        },
        warning: {
          DEFAULT: "hsl(var(--warning))",
          foreground: "hsl(var(--warning-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          border: "hsl(var(--sidebar-border))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },

      /* ELEVACIÓN
         El tinte verde KOTAN vivía en una regla suelta de index.css que se emitía FUERA de
         @layer, así que en el CSS compilado quedaba después de .shadow-sm/.md/.lg/.2xl y ganaba
         por orden: el shadow-sm de Card no se pintaba nunca y la píldora KPI seleccionada había
         perdido su señal de elevación. Ahora el tinte es el valor mismo de la escala, así que
         cada utilidad vuelve a funcionar y además se distinguen entre sí.
         `xs` se agrega porque el proyecto ya la usaba en 6 sitios y en Tailwind v3 no existe:
         esas 6 clases no hacían absolutamente nada. */
      boxShadow: {
        xs: "0 1px 2px 0 rgba(0, 192, 75, 0.05)",
        sm: "0 1px 3px 0 rgba(0, 192, 75, 0.07), 0 1px 2px -1px rgba(0, 192, 75, 0.06)",
        DEFAULT: "0 1px 3px 0 rgba(0, 192, 75, 0.09), 0 1px 2px -1px rgba(0, 192, 75, 0.07)",
        md: "0 4px 6px -1px rgba(0, 192, 75, 0.10), 0 2px 4px -2px rgba(0, 192, 75, 0.08)",
        lg: "0 10px 15px -3px rgba(0, 192, 75, 0.11), 0 4px 6px -4px rgba(0, 192, 75, 0.09)",
        xl: "0 20px 25px -5px rgba(0, 192, 75, 0.12), 0 8px 10px -6px rgba(0, 192, 75, 0.09)",
        "2xl": "0 25px 50px -12px rgba(0, 0, 0, 0.22)",
        /* El resplandor del botón principal. Va aquí y NO como `shadow-[...]` en el componente:
           Tailwind descarta un valor arbitrario que mezcle `/` con comas —lee el `/` como el
           separador de opacidad— y la clase sencillamente no se genera, sin avisar. Ya nos pasó en
           la fase 9 con la tinta de las sombras.
           El color sale de `--brand` (#00C04B exacto) y no de `--primary`, que en tema claro es el
           verde oscuro accesible y sobre blanco da un halo grisáceo en vez de luz. */
        resplandor: "0 2px 12px -1px hsl(var(--brand) / 0.55), 0 0 0 1px hsl(var(--brand) / 0.14)",
        "resplandor-fuerte": "0 6px 22px -2px hsl(var(--brand) / 0.75), 0 0 0 1px hsl(var(--brand) / 0.22)",
        "resplandor-hundido": "0 1px 6px -1px hsl(var(--brand) / 0.55)",
        inner: "inset 0 2px 4px 0 rgba(0, 0, 0, 0.05)",
        none: "none",
      },

      /* MOVIMIENTO — tres duraciones y una curva, para dejar de escribirlas a mano. */
      transitionDuration: {
        rapida: "120ms",
        normal: "200ms",
        lenta: "320ms",
      },
      transitionTimingFunction: {
        kotan: "cubic-bezier(0.32, 0.72, 0, 1)",
      },

      /* CAPAS — antes el fondo oscuro del modal y el modal compartían z-50 y solo funcionaba por
         el orden del DOM; los desplegables dentro de un modal también empataban. */
      zIndex: {
        nav: "40",
        overlay: "50",
        modal: "60",
        popover: "70",
        toast: "80",
      },
      keyframes: {
        /* El latido del logo dentro del cargador (paso 48): apenas 4% de escala. Se nota que
           está vivo sin que el candado "rebote", que es lo que se ve barato. */
        "latido-kotan": {
          "0%, 100%": { transform: "scale(1)", opacity: "0.92" },
          "50%": { transform: "scale(1.04)", opacity: "1" },
        },
        /* Las ondas del radar (paso 48b): salen del logo y se desvanecen, como el pulso de un
           rastreador. Tres anillos desfasados dan la sensación de latido continuo. */
        "onda-kotan": {
          "0%": { transform: "scale(0.55)", opacity: "0.85" },
          "100%": { transform: "scale(1.25)", opacity: "0" },
        },
        /* La sacudida del login cuando la contraseña está mal (paso 64), como la ventana de
           entrada de macOS: tres vaivenes cortos que se van apagando, medio segundo en total.
           Solo `transform`, así que la compone la GPU; y respeta el interruptor de movimiento
           de index.css como todo lo demás (con él puesto, dura 0.01 ms: no se ve). */
        "sacudida-kotan": {
          "0%, 100%": { transform: "translateX(0)" },
          "15%": { transform: "translateX(-10px)" },
          "30%": { transform: "translateX(8px)" },
          "45%": { transform: "translateX(-6px)" },
          "60%": { transform: "translateX(4px)" },
          "75%": { transform: "translateX(-2px)" },
        },
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
      },
      animation: {
        "latido-kotan": "latido-kotan 1.4s ease-in-out infinite",
        "onda-kotan": "onda-kotan 2.1s ease-out infinite",
        "sacudida-kotan": "sacudida-kotan 0.5s cubic-bezier(0.36, 0.07, 0.19, 0.97) both",
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
      },
    },
  },
  plugins: [tailwindcssAnimate],
};
