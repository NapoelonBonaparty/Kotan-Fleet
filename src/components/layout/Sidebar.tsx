import { createContext, useContext, useState, type ReactNode } from "react";
import { NavLink } from "react-router-dom";

import { AvatarUsuario } from "@/components/common/AvatarUsuario";
import {
  Car,
  FileBarChart2,
  ClipboardList,
  HardHat,
  LayoutDashboard,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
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

/**
 * ¿El menú está encogido? (paso 60)
 *
 * Va por contexto y no por prop porque las tres piezas del menú —marca, navegación y pie— se usan
 * TAMBIÉN dentro del cajón «Más» del móvil, donde nunca debe encogerse. Con contexto, el cajón
 * simplemente no lo provee y ahí siempre sale completo; pasarlo por prop obligaría a acordarse de
 * mandar `false` en cada uso, y ese es el tipo de detalle que se olvida.
 */
const ContextoMenu = createContext(false);

/** Recuerda la preferencia entre sesiones — a quien le gusta el menú chico, le gusta siempre. */
const CLAVE_COLAPSO = "kotan-menu-colapsado";

function ProveedorMenu({ colapsado, children }: { colapsado: boolean; children: ReactNode }) {
  return <ContextoMenu.Provider value={colapsado}>{children}</ContextoMenu.Provider>;
}

function useMenuColapsado() {
  return useContext(ContextoMenu);
}

export function SidebarBrand({
  className,
  onAlternar,
}: {
  className?: string;
  /**
   * Encoger/ampliar el menú (paso 62). Va por prop y NO por contexto a propósito: la marca
   * también vive en el cajón «Más» del móvil, donde el botón no debe existir — el cajón
   * simplemente no pasa la prop. Pedido de Rodrigo: el botón arriba, junto a la marca, solo
   * icono — antes era un renglón con texto al pie del menú, lejos de donde uno mira.
   */
  onAlternar?: () => void;
}) {
  const colapsado = useMenuColapsado();
  return (
    <div
      className={cn(
        "border-b border-sidebar-border bg-sidebar/50",
        // Encogido, marca y botón no caben lado a lado en 72px: se apilan.
        colapsado ? "flex flex-col items-center gap-1 px-2 py-2" : "flex h-16 items-center gap-3 px-4",
        className,
      )}
    >
      {/* El logo ya trae sus esquinas redondeadas y su fondo verde (paso 64): sin `rounded-full`
          (lo recortaba en círculo) ni anillo ni punto verde encima — sobre un ícono verde se perdían. */}
      <img
        src={kotanLogo}
        alt="KOTAN Seguridad Digital"
        className="h-9 w-9 shrink-0 object-contain rounded-[22%] shadow-sm"
      />
      {!colapsado && (
        <div className="leading-tight flex-1 min-w-0">
          <p className="text-sm font-black text-sidebar-foreground tracking-tight truncate">KOTAN Fleet</p>
          <p className="text-[11px] font-medium text-sidebar-foreground/60 truncate">Seguridad Digital</p>
        </div>
      )}
      {onAlternar && (
        <button
          type="button"
          onClick={onAlternar}
          aria-pressed={colapsado}
          aria-label={colapsado ? "Ampliar el menú lateral" : "Encoger el menú lateral"}
          title={colapsado ? "Ampliar el menú" : "Encoger el menú"}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sidebar-foreground/60 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {colapsado ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
      )}
    </div>
  );
}

export function SidebarUserFooter({ onLogout }: { onLogout?: () => void }) {
  const { usuario, logout } = useAuth();
  const colapsado = useMenuColapsado();

  async function handleLogout() {
    if (onLogout) onLogout();
    await logout();
  }

  if (!usuario) return null;

  return (
    <div className={cn("border-t border-sidebar-border bg-sidebar/50 mt-auto", colapsado ? "p-2" : "p-3")}>
      <div
        className={cn(
          "flex items-center rounded-xl bg-sidebar-accent/50 border border-sidebar-border/60",
          colapsado ? "flex-col gap-1 p-1.5" : "gap-3 p-2",
        )}
      >
        <AvatarUsuario nombre={usuario.nombre} foto={usuario.fotoPerfilThumbUrl} tamano={colapsado ? "sm" : "md"} />
        {!colapsado && (
          <div className="flex-1 min-w-0">
            <p className="text-xs font-bold text-sidebar-foreground truncate">{usuario.nombre}</p>
            <p className="text-[10px] text-sidebar-foreground/60 font-medium truncate">
              {ROL_LABELS[usuario.rol] ?? usuario.rol}
            </p>
          </div>
        )}
        <button
          type="button"
          onClick={handleLogout}
          title={colapsado ? `${usuario.nombre} — cerrar sesión` : "Cerrar sesión"}
          aria-label="Cerrar sesión"
          className="rounded-lg p-1.5 text-sidebar-foreground/60 transition-colors hover:bg-rose-500/10 hover:text-rose-500"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const { usuario } = useAuth();
  const colapsado = useMenuColapsado();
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
    <nav className={cn("flex-1 overflow-y-auto space-y-4", colapsado ? "p-2" : "p-3")}>
      {/* Sección Operaciones */}
      {operacionItems.length > 0 && (
        <div className="space-y-1">
          {colapsado ? (
            <div className="mx-2 border-t border-sidebar-border/60" role="presentation" />
          ) : (
            <p className="px-3 text-[10px] font-bold tracking-wider uppercase text-sidebar-foreground/75">Monitoreo y Flota</p>
          )}
          {operacionItems.map((item) => (
            <SidebarLink key={item.to} item={item} onNavigate={onNavigate} />
          ))}
        </div>
      )}

      {/* Sección Gestión */}
      {gestionItems.length > 0 && (
        <div className="space-y-1 pt-1">
          {colapsado ? (
            <div className="mx-2 border-t border-sidebar-border/60" role="presentation" />
          ) : (
            <p className="px-3 text-[10px] font-bold tracking-wider uppercase text-sidebar-foreground/75">Servicios y Control</p>
          )}
          {gestionItems.map((item) => (
            <SidebarLink key={item.to} item={item} onNavigate={onNavigate} />
          ))}
        </div>
      )}

      {/* Sección Sistema */}
      {sistemaItems.length > 0 && (
        <div className="space-y-1 pt-1">
          {colapsado ? (
            <div className="mx-2 border-t border-sidebar-border/60" role="presentation" />
          ) : (
            <p className="px-3 text-[10px] font-bold tracking-wider uppercase text-sidebar-foreground/75">Administración</p>
          )}
          {sistemaItems.map((item) => (
            <SidebarLink key={item.to} item={item} onNavigate={onNavigate} />
          ))}
        </div>
      )}
    </nav>
  );
}

function SidebarLink({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  const colapsado = useMenuColapsado();
  return (
    <NavLink
      to={item.to}
      end={item.to === "/"}
      onClick={onNavigate}
      // Con el menú encogido el texto desaparece, así que el nombre del módulo tiene que seguir
      // llegando por otro lado: `title` para el ratón y `aria-label` para el lector de pantalla.
      // Sin esto el menú colapsado son siete iconos sin nombre.
      title={colapsado ? item.label : undefined}
      aria-label={colapsado ? item.label : undefined}
      className={({ isActive }) =>
        cn(
          "flex items-center rounded-xl text-sm font-medium transition-all group select-none min-h-[44px]",
          colapsado ? "justify-center px-2 py-2.5" : "gap-3 px-3 py-2.5",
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
          {!colapsado && <span className="truncate">{item.label}</span>}
        </>
      )}
    </NavLink>
  );
}

/**
 * El menú lateral de escritorio, encogible a solo iconos (paso 60).
 *
 * La preferencia se guarda en `localStorage` y no en la URL: no es «dónde estoy» —que es lo que
 * viaja en la dirección— sino «cómo me gusta ver la app». Nadie comparte un enlace queriendo que
 * al otro le llegue el menú encogido.
 *
 * Se lee ANTES del primer render (en el inicializador del useState) para que no haya un parpadeo
 * de menú ancho antes de encogerse, igual que hace el tema en index.html.
 */
export function Sidebar() {
  const [colapsado, setColapsado] = useState(() => {
    try {
      return localStorage.getItem(CLAVE_COLAPSO) === "1";
    } catch {
      // Modo privado o almacenamiento bloqueado: se abre ancho, que es el default sensato.
      return false;
    }
  });

  function alternar() {
    setColapsado((previo) => {
      const siguiente = !previo;
      try {
        localStorage.setItem(CLAVE_COLAPSO, siguiente ? "1" : "0");
      } catch {
        // Que no se pueda recordar la preferencia no debe impedir usarla ahora.
      }
      return siguiente;
    });
  }

  return (
    <ProveedorMenu colapsado={colapsado}>
      <aside
        className={cn(
          "hidden shrink-0 flex-col border-r border-sidebar-border bg-sidebar md:flex h-pantalla",
          // La transición es de ancho, no de opacidad: el contenido no debe parpadear.
          "transition-[width] duration-normal ease-out motion-reduce:transition-none",
          colapsado ? "w-[72px]" : "w-64",
        )}
      >
        <SidebarBrand onAlternar={alternar} />
        <SidebarNav />

        <SidebarUserFooter />
      </aside>
    </ProveedorMenu>
  );
}
