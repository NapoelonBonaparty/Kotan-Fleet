import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

/** Nombre exacto que Tailwind espera en el elemento raíz (`darkMode: ["class"]` en tailwind.config.js). */
const CLASE_OSCURO = "dark";
/** Misma clave que usa el script anti-parpadeo en index.html — si se cambia aquí, cambiarla también ahí. */
const CLAVE_STORAGE = "kotan-tema";

export type Tema = "claro" | "oscuro";

interface ThemeContextValue {
  /** Tema actualmente aplicado. */
  tema: Tema;
  /** Cambia entre "claro" y "oscuro". */
  alternarTema: () => void;
  /** Fija un tema específico (no solo alternar). */
  setTema: (tema: Tema) => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

function leerTemaInicial(): Tema {
  const guardado = window.localStorage.getItem(CLAVE_STORAGE);
  if (guardado === "claro" || guardado === "oscuro") return guardado;
  // Sin preferencia guardada todavía: usar la del sistema operativo/navegador.
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "oscuro" : "claro";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [tema, setTema] = useState<Tema>(leerTemaInicial);

  // Aplica la clase en <html> (no en un <div> interno) para que también la hereden los
  // portales de Radix (Dialog, Select, DropdownMenu, Sheet) y los toasts de sonner, que se
  // montan directo en <body>/fuera del árbol de React de la app.
  useEffect(() => {
    document.documentElement.classList.toggle(CLASE_OSCURO, tema === "oscuro");
    window.localStorage.setItem(CLAVE_STORAGE, tema);
  }, [tema]);

  function alternarTema() {
    setTema((actual) => (actual === "oscuro" ? "claro" : "oscuro"));
  }

  return <ThemeContext.Provider value={{ tema, alternarTema, setTema }}>{children}</ThemeContext.Provider>;
}

export function useTema() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTema debe usarse dentro de <ThemeProvider>");
  return ctx;
}
