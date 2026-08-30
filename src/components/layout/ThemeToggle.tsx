import { Moon, Sun } from "lucide-react";

import { useTema } from "@/context/ThemeContext";
import { Button } from "@/components/ui/button";

/** Botón para alternar modo claro/oscuro en toda la app. Vive en el Navbar (visible en escritorio
 *  y móvil, ver AppLayout) para que esté a un click de distancia sin importar la pantalla. */
export function ThemeToggle() {
  const { tema, alternarTema } = useTema();
  const esOscuro = tema === "oscuro";
  const etiqueta = esOscuro ? "Cambiar a modo claro" : "Cambiar a modo oscuro";

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={alternarTema}
      title={etiqueta}
      className="h-9 w-9 rounded-lg text-foreground hover:bg-accent"
    >
      {esOscuro ? <Sun className="h-[1.1rem] w-[1.1rem]" /> : <Moon className="h-[1.1rem] w-[1.1rem]" />}
      <span className="sr-only">{etiqueta}</span>
    </Button>
  );
}
