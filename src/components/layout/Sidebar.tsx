import { NavLink } from "react-router-dom";
import {
  Car,
  FileBarChart2,
  ClipboardList,
  HardHat,
  LayoutDashboard,
  LogOut,
  Map,
  Radio,
  UserCog,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";

import kotanLogo from "@/assets/logo.svg";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { tieneAccesoModulo } from "@/utils/permisos";
import { ROL_LABELS } from "@/types";
import type { ModuloApp } from "@/types";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  section: "operacion" | "gestion" | "sistema";
  modulo?: ModuloApp;
  soloAdmin?: boolean;
  /** Solo lo ve el rol TECNICO. */
  soloTecnico?: boolean;
  /** Lo ve todo el mundo MENOS el TECNICO. */
  ocultarTecnico?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  /* El técnico entra a «Mi trabajo» y no al tablero del negocio (paso 49). Se distinguen con
     `soloTecnico`/`ocultarTecnico` en vez de duplicar la lista. */
  { to: "/", label: "Mi trabajo", icon: ClipboardList, section: "operacion", soloTecnico: true },
  { to: "/", label: "Dashboard", icon: LayoutDashboard, section: "operacion", ocultarTecnico: true },
  /* Paso 50: la oficina también entra a la pantalla de campo, para supervisar lo que hacen los
     instaladores VIENDO LO MISMO que ellos. Al técnico no se le repite: para él ya es su inicio. */
  { to: "/mi-trabajo", label: "Trabajo de campo", icon: HardHat, modulo: "mantenimientos", section: "gestion", ocultarTecnico: true },
  { to: "/clientes", label: "Clientes", icon: Users, modulo: "clientes", section: "operacion" },
  { to: "/vehiculos", label: "Vehículos", icon: Car, modulo: "vehiculos", section: "operacion" },
  { to: "/mapa", label: "Mapa de flota", icon: Map, modulo: "mapa", section: "operacion" },
  { to: "/inventario", label: "Inventario", icon: Radio, modulo: "inventario", section: "operacion" },

  { to: "/mantenimientos", label: "Mantenimientos", icon: Wrench, modulo: "mantenimientos", section: "gestion" },
  { to: "/reportes", label: "Reportes", icon: FileBarChart2, modulo: "reportes", section: "gestion" },
  { to: "/finanzas", label: "Finanzas", icon: Wallet, modulo: "finanzas", section: "gestion" },

  { to: "/usuarios", label: "Usuarios", icon: UserCog, soloAdmin: true, section: "sistema" },
];

export function SidebarBrand({ className }: { className?: string }) {
  return (
    <div className={cn("flex h-16 items-center gap-3 border-b border-sidebar-border px-4 bg-sidebar/50", className)}>
      <div className="relative">
        <img
          src={kotanLogo}
          alt="KOTAN Seguridad Digital"
          className="h-9 w-9 object-contain rounded-full shadow-sm ring-2 ring-brand/50"
        />
        <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-brand ring-2 ring-sidebar" />
      </div>
      <div className="leading-tight flex-1 min-w-0">
        <p className="text-sm font-black text-sidebar-foreground tracking-tight truncate">KOTAN Fleet</p>
        <p className="text-[11px] font-medium text-sidebar-foreground/60 truncate">Seguridad Digital</p>
      </div>
    </div>
  );
}

export function SidebarUserFooter({ onLogout }: { onLogout?: () => void }) {
  const { usuario, logout } = useAuth();

  const iniciales = usuario?.nombre
    ? usuario.nombre
        .split(" ")
        .map((p) => p[0])
        .slice(0, 2)
        .join("")
        .toUpperCase()
    : "K";

  async function handleLogout() {
    if (onLogout) onLogout();
    await logout();
  }

  if (!usuario) return null;

  return (
    <div className="p-3 border-t border-sidebar-border bg-sidebar/50 mt-auto">
      <div className="flex items-center gap-3 p-2 rounded-xl bg-sidebar-accent/50 border border-sidebar-border/60">
        <div className="h-9 w-9 rounded-lg bg-primary/10 text-primary font-bold text-xs flex items-center justify-center border border-primary/20 shrink-0">
          {iniciales}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-bold text-sidebar-foreground truncate">{usuario.nombre}</p>
          <p className="text-[10px] text-sidebar-foreground/60 font-medium truncate">
            {ROL_LABELS[usuario.rol] ?? usuario.rol}
          </p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          title="Cerrar sesión"
          aria-label="Cerrar sesión"
          className="p-1.5 rounded-lg text-sidebar-foreground/60 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const { usuario } = useAuth();
  const items = NAV_ITEMS.filter((item) => {
    if (!usuario) return false;
    if (item.soloAdmin) return usuario.rol === "ADMIN";
    if (item.soloTecnico && usuario.rol !== "TECNICO") return false;
    if (item.ocultarTecnico && usuario.rol === "TECNICO") return false;
    if (item.modulo) return tieneAccesoModulo(usuario, item.modulo);
    return true;
  });

  const operacionItems = items.filter((i) => i.section === "operacion");
  const gestionItems = items.filter((i) => i.section === "gestion");
  const sistemaItems = items.filter((i) => i.section === "sistema");

  return (
    <nav className="flex-1 overflow-y-auto p-3 space-y-4">
      {/* Sección Operaciones */}
      {operacionItems.length > 0 && (
        <div className="space-y-1">
          <p className="px-3 text-[10px] font-bold tracking-wider uppercase text-sidebar-foreground/75">
            Monitoreo y Flota
          </p>
          {operacionItems.map((item) => (
            <SidebarLink key={item.to} item={item} onNavigate={onNavigate} />
          ))}
        </div>
      )}

      {/* Sección Gestión */}
      {gestionItems.length > 0 && (
        <div className="space-y-1 pt-1">
          <p className="px-3 text-[10px] font-bold tracking-wider uppercase text-sidebar-foreground/75">
            Servicios y Control
          </p>
          {gestionItems.map((item) => (
            <SidebarLink key={item.to} item={item} onNavigate={onNavigate} />
          ))}
        </div>
      )}

      {/* Sección Sistema */}
      {sistemaItems.length > 0 && (
        <div className="space-y-1 pt-1">
          <p className="px-3 text-[10px] font-bold tracking-wider uppercase text-sidebar-foreground/75">
            Administración
          </p>
          {sistemaItems.map((item) => (
            <SidebarLink key={item.to} item={item} onNavigate={onNavigate} />
          ))}
        </div>
      )}
    </nav>
  );
}

function SidebarLink({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  return (
    <NavLink
      to={item.to}
      end={item.to === "/"}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all group select-none min-h-[44px]",
          isActive
            ? "bg-primary text-primary-foreground font-semibold shadow-sm shadow-primary/20"
            : "text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-foreground"
        )
      }
    >
      {({ isActive }) => (
        <>
          <div
            className={cn(
              "flex h-7 w-7 items-center justify-center rounded-lg transition-colors shrink-0",
              isActive ? "bg-primary-foreground/15 text-primary-foreground" : "text-sidebar-foreground/60 group-hover:text-sidebar-foreground"
            )}
          >
            <item.icon className="h-4 w-4" />
          </div>
          <span className="truncate">{item.label}</span>
        </>
      )}
    </NavLink>
  );
}

export function Sidebar() {
  return (
    <aside className="hidden w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar md:flex h-pantalla">
      <SidebarBrand />
      <SidebarNav />
      <SidebarUserFooter />
    </aside>
  );
}
