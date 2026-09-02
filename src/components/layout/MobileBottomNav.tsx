import { Car, LayoutDashboard, Map, Menu, Radio, Users, Wrench } from "lucide-react";
import { NavLink, useLocation } from "react-router-dom";
import { useState } from "react";

import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { tieneAccesoModulo } from "@/utils/permisos";
import type { ModuloApp } from "@/types";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { SidebarBrand, SidebarNav, SidebarUserFooter } from "@/components/layout/Sidebar";

/**
 * Candidatos de la barra, en orden de prioridad. Se filtran por permisos y se toman los primeros
 * tres — «Inicio» y «Más» son fijos.
 *
 * ⚠ POR QUÉ SE FILTRA (defecto encontrado en el paso 54, simulando la app con 10 usuarios): esta
 * lista estaba FIJA. Un técnico —que solo tiene Inventario y Mantenimientos— veía «Clientes»,
 * «Vehículos» y «Mapa» en su barra, y al tocarlas `ProtectedRoute` lo rebotaba al inicio. Tres de
 * sus cinco pestañas no llevaban a ningún lado. El Sidebar sí filtraba; esta barra no, y en
 * móvil la barra es lo único que se ve.
 */
const CANDIDATOS: { to: string; label: string; icon: typeof Users; modulo: ModuloApp }[] = [
  { to: "/clientes", label: "Clientes", icon: Users, modulo: "clientes" },
  { to: "/vehiculos", label: "Vehículos", icon: Car, modulo: "vehiculos" },
  { to: "/mapa", label: "Mapa", icon: Map, modulo: "mapa" },
  { to: "/mantenimientos", label: "Órdenes", icon: Wrench, modulo: "mantenimientos" },
  { to: "/inventario", label: "Inventario", icon: Radio, modulo: "inventario" },
];

export function MobileBottomNav() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  const { usuario } = useAuth();

  const navLinks = [
    { to: "/", label: "Inicio", icon: LayoutDashboard },
    ...(usuario ? CANDIDATOS.filter((c) => tieneAccesoModulo(usuario, c.modulo)).slice(0, 3) : []),
  ];

  /**
   * En móvil el Sidebar está oculto, así que esta barra es la única señal de ubicación — y solo
   * muestra 4 de los 9 módulos. Estando en Finanzas, Inventario, Mantenimientos, Reportes o
   * Usuarios NADA aparecía seleccionado: la pantalla no decía en qué parte del sistema estabas.
   * Ahora en esos casos se marca «Más», que es justo por donde se llegó.
   */
  const enOtroModulo = !navLinks.some((l) => (l.to === "/" ? pathname === "/" : pathname.startsWith(l.to)));

  return (
    <>
      <nav className="fixed bottom-0 left-0 right-0 z-nav border-t bg-background/95 backdrop-blur-md supports-[backdrop-filter]:bg-background/85 md:hidden flex items-center justify-around h-14 px-2 safe-area-pb shadow-lg">
        {navLinks.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            end={link.to === "/"}
            className={({ isActive }) =>
              cn(
                "flex flex-col items-center justify-center flex-1 py-1 rounded-lg text-[10px] font-medium transition-all select-none",
                isActive
                  ? "text-primary font-bold"
                  : "text-muted-foreground hover:text-foreground active:scale-95"
              )
            }
          >
            {({ isActive }) => (
              <>
                <div
                  className={cn(
                    "flex h-6 w-10 items-center justify-center rounded-full transition-all mb-0.5",
                    isActive ? "bg-primary/15 text-primary" : "text-muted-foreground"
                  )}
                >
                  <link.icon className="h-4 w-4" />
                </div>
                <span>{link.label}</span>
              </>
            )}
          </NavLink>
        ))}

        {/* Botón de Menú Completo */}
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-current={enOtroModulo ? "page" : undefined}
          className={cn(
            "flex flex-col items-center justify-center flex-1 py-1 rounded-lg text-[10px] font-medium transition-all active:scale-95 select-none",
            enOtroModulo ? "text-primary font-bold" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <div
            className={cn(
              "flex h-6 w-10 items-center justify-center rounded-full mb-0.5",
              enOtroModulo ? "bg-primary/15 text-primary" : "text-muted-foreground",
            )}
          >
            <Menu className="h-4 w-4" />
          </div>
          <span>Más</span>
        </button>
      </nav>

      {/* Drawer al tocar 'Más' */}
      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent
          side="left"
          className="w-[85vw] max-w-[320px] bg-sidebar p-0 text-sidebar-foreground flex flex-col h-full overflow-hidden border-r shadow-2xl z-modal"
        >
          <SheetTitle className="sr-only">Menú Completo de Navegación</SheetTitle>
          <SidebarBrand className="pr-12" />
          <SidebarNav onNavigate={() => setMenuOpen(false)} />
          <SidebarUserFooter onLogout={() => setMenuOpen(false)} />
        </SheetContent>
      </Sheet>
    </>
  );
}
