import { NavLink } from "react-router-dom";
import { Car, FileBarChart2, LayoutDashboard, Map, Radio, UserCog, Users, Wallet, Wrench, type LucideIcon } from "lucide-react";

import kotanLogo from "@/assets/logo.svg";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { tieneAccesoModulo } from "@/utils/permisos";
import type { ModuloApp } from "@/types";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Módulo personalizable por persona (ver módulo de Usuarios) — si se omite junto con
   *  `soloAdmin`, cualquier staff activo ve el ítem (ej. Dashboard). */
  modulo?: ModuloApp;
  /** Ítem que SIEMPRE depende solo del rol, nunca ajustable por un Admin (hoy solo Usuarios —
   *  evita que alguien pueda darle a otra persona acceso a administrar cuentas). */
  soloAdmin?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/clientes", label: "Clientes", icon: Users, modulo: "clientes" },
  { to: "/vehiculos", label: "Vehículos", icon: Car, modulo: "vehiculos" },
  { to: "/mapa", label: "Mapa de flota", icon: Map, modulo: "mapa" },
  { to: "/inventario", label: "Inventario GPS", icon: Radio, modulo: "inventario" },
  { to: "/mantenimientos", label: "Mantenimientos", icon: Wrench, modulo: "mantenimientos" },
  { to: "/reportes", label: "Reportes", icon: FileBarChart2, modulo: "reportes" },
  { to: "/finanzas", label: "Finanzas", icon: Wallet, modulo: "finanzas" },
  { to: "/usuarios", label: "Usuarios", icon: UserCog, soloAdmin: true },
];

export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const { usuario } = useAuth();
  const items = NAV_ITEMS.filter((item) => {
    if (!usuario) return false;
    if (item.soloAdmin) return usuario.rol === "ADMIN";
    if (item.modulo) return tieneAccesoModulo(usuario, item.modulo);
    return true;
  });

  return (
    <nav className="flex flex-1 flex-col gap-1 p-3">
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.to === "/"}
          onClick={onNavigate}
          className={({ isActive }) =>
            cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-sidebar-foreground/80 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
              isActive && "bg-sidebar-accent text-sidebar-accent-foreground",
            )
          }
        >
          <item.icon className="h-4 w-4 shrink-0" />
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}

export function SidebarBrand() {
  return (
    <div className="flex h-14 items-center gap-2.5 border-b border-sidebar-border px-4">
      <img
        src={kotanLogo}
        alt="KOTAN Seguridad Digital"
        className="h-8 w-8 object-contain rounded-full shadow-sm"
      />
      <div className="leading-tight">
        <p className="text-sm font-bold text-sidebar-foreground tracking-tight">KOTAN Fleet</p>
        <p className="text-[11px] font-medium text-sidebar-foreground/60">Seguridad Digital</p>
      </div>
    </div>
  );
}

export function Sidebar() {
  return (
    <aside className="hidden w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar md:flex">
      <SidebarBrand />
      <SidebarNav />
    </aside>
  );
}
