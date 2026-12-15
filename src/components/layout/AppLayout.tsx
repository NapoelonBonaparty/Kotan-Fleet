import { useEffect, useRef } from "react";
import { Outlet, useLocation } from "react-router-dom";

import { LimiteDeError } from "@/components/common/LimiteDeError";
import { Sidebar } from "@/components/layout/Sidebar";
import { Navbar } from "@/components/layout/Navbar";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { useAtajosGlobales } from "@/hooks/useAtajosGlobales";
import { useEnlacesPendientes } from "@/hooks/useEnlacesPendientes";

export function AppLayout() {
  const { pathname } = useLocation();
  useAtajosGlobales();
  useEnlacesPendientes();
  const contenidoRef = useRef<HTMLElement>(null);

  // Al cambiar de módulo, el foco se quedaba donde estaba —normalmente en un enlace del menú— y
  // el lector de pantalla seguía leyendo ahí mientras la pantalla ya había cambiado por completo.
  // Mover el foco al contenido hace que se anuncie el módulo nuevo, y de paso lleva el scroll
  // arriba. Se ignora la primera carga: ahí el foco natural del navegador ya está bien.
  const primeraCarga = useRef(true);
  useEffect(() => {
    if (primeraCarga.current) {
      primeraCarga.current = false;
      return;
    }
    contenidoRef.current?.focus();
  }, [pathname]);

  return (
    <div className="flex h-pantalla overflow-hidden bg-background">
      {/* Primer elemento enfocable de la página. En Inventario eran ~18 tabulaciones para llegar
          a la primera fila de la tabla. Invisible hasta que recibe foco. */}
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-toast focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
      >
        Saltar al contenido
      </a>
      <Sidebar />
      <div className="flex flex-1 flex-col overflow-hidden relative">
        <Navbar />
        <main
          id="contenido"
          ref={contenidoRef}
          tabIndex={-1}
          className="flex-1 overflow-y-auto pb-barra-movil md:pb-0 focus:outline-none"
        >
          <LimiteDeError clave={pathname}>
            <Outlet />
          </LimiteDeError>
        </main>
        <MobileBottomNav />
      </div>
    </div>
  );
}
