import { Component, useState, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, Loader2, RefreshCw, WifiOff } from "lucide-react";

import { Button } from "@/components/ui/button";

/**
 * El fusible de la aplicación.
 *
 * Sin esto, cualquier error al pintar desmonta TODO el árbol de React y queda la pantalla negra,
 * sin mensaje. El caso real: los módulos se descargan al entrar a ellos (`lazy` en App.tsx), y la
 * descarga falla si no hay internet o si se publicó una versión nueva con la app abierta (los
 * archivos de la versión anterior ya no existen en el servidor).
 *
 * Va en dos lugares: alrededor del contenido (AppLayout), para que el menú siga vivo y se pueda
 * ir a otro módulo, y alrededor de toda la app (main.tsx), como última red.
 */

/** Los navegadores redactan distinto la misma falla: no se pudo descargar un pedazo de la app. */
function esFallaDeDescarga(error: Error): boolean {
  return /dynamically imported module|importing a module script|module script failed|unable to preload/i.test(error.message);
}

interface Props {
  children: ReactNode;
  /** Al cambiar (p. ej. la ruta), se olvida el error: lo que falló en un módulo no bloquea otro. */
  clave?: string;
}

interface Estado {
  error: Error | null;
}

export class LimiteDeError extends Component<Props, Estado> {
  state: Estado = { error: null };

  static getDerivedStateFromError(error: unknown): Estado {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error("Error al mostrar la pantalla:", error, info.componentStack);
  }

  componentDidUpdate(anterior: Props) {
    if (this.state.error && anterior.clave !== this.props.clave) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return <AvisoDeError deDescarga={esFallaDeDescarga(this.state.error)} />;
  }
}

function AvisoDeError({ deDescarga }: { deDescarga: boolean }) {
  const [revisando, setRevisando] = useState(false);
  const [sinConexion, setSinConexion] = useState(false);

  /**
   * Recargar sin internet cambiaría este aviso por la página de error del navegador y se perdería
   * lo que sí estaba abierto. Primero se comprueba que el servidor conteste.
   */
  async function volverACargar() {
    setRevisando(true);
    setSinConexion(false);
    try {
      const respuesta = await fetch(import.meta.env.BASE_URL, { cache: "no-store" });
      if (!respuesta.ok) throw new Error(`El servidor contestó ${respuesta.status}`);
      window.location.reload();
    } catch (error) {
      console.error("Todavía no se puede volver a cargar:", error);
      setSinConexion(true);
      setRevisando(false);
    }
  }

  const Icono = deDescarga ? WifiOff : AlertTriangle;
  return (
    <div role="alert" className="flex min-h-[70vh] w-full items-center justify-center bg-background p-6 text-foreground">
      <div className="flex max-w-md flex-col items-center gap-3 text-center">
        <Icono className="h-10 w-10 text-warning" aria-hidden="true" />
        <h2 className="text-lg font-semibold">{deDescarga ? "No se pudo abrir esta sección" : "Algo falló al mostrar esta pantalla"}</h2>
        <p className="text-sm text-muted-foreground">
          {deDescarga
            ? "Puede que no haya internet o que se haya publicado una versión nueva. Revisa tu conexión y vuelve a cargar."
            : "Vuelve a cargar para intentarlo de nuevo. Si se repite, avisa a quien administra el sistema."}
        </p>
        <Button onClick={() => void volverACargar()} disabled={revisando}>
          {revisando ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          {revisando ? "Revisando conexión…" : "Volver a cargar"}
        </Button>
        {sinConexion && <p className="text-sm text-warning">Todavía no hay conexión. Inténtalo otra vez en un momento.</p>}
      </div>
    </div>
  );
}
