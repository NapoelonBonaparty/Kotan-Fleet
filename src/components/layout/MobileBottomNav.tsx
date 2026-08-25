import { Car, LayoutDashboard, Map, Menu, Users } from "lucide-react";
import { NavLink } from "react-router-dom";
import { useState } from "react";

import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { SidebarBrand, SidebarNav, SidebarUserFooter } from "@/components/layout/Sidebar";

export function MobileBottomNav() {
  const [menuOpen, setMenuOpen] = useState(false);

  const navLinks = [
    { to: "/", label: "Inicio", icon: LayoutDashboard },
    { to: "/clientes", label: "Clientes", icon: Users },
    { to: "/vehiculos", label: "Vehículos", icon: Car },
    { to: "/mapa", label: "Mapa", icon: Map },
  ];

  return (
    <>
      <nav className="fixed bottom-0 left-0 right-0 z-40 border-t bg-background/95 backdrop-blur-md supports-[backdrop-filter]:bg-background/85 md:hidden flex items-center justify-around h-14 px-2 safe-area-pb shadow-lg">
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
          className="flex flex-col items-center justify-center flex-1 py-1 rounded-lg text-[10px] font-medium text-muted-foreground hover:text-foreground transition-all active:scale-95 select-none"
        >
          <div className="flex h-6 w-10 items-center justify-center rounded-full text-muted-foreground mb-0.5">
            <Menu className="h-4 w-4" />
          </div>
          <span>Más</span>
        </button>
      </nav>

      {/* Drawer al tocar 'Más' */}
      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent
          side="left"
          className="w-[85vw] max-w-[320px] bg-sidebar p-0 text-sidebar-foreground flex flex-col h-full overflow-hidden border-r shadow-2xl z-50"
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
