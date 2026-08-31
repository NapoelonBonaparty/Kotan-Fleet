import { useEffect, type ReactNode } from "react";

interface PageContainerProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  children?: ReactNode;
}

/** Nombre corto del sistema, para la pestaña del navegador. */
const APP = "KOTAN Fleet";

export function PageContainer({ title, description, actions, children }: PageContainerProps) {
  // El <title> de index.html era fijo, así que con varias pestañas abiertas —cosa normal en una
  // oficina: una en Clientes, otra en Finanzas— todas se llamaban igual y había que adivinar cuál
  // era cuál. Las nueve páginas del sistema pasan por aquí, así que basta con hacerlo una vez.
  useEffect(() => {
    document.title = `${title} · ${APP}`;
  }, [title]);

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  );
}
