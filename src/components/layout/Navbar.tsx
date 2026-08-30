import { useState } from "react";
import { LogOut, Menu, User as UserIcon } from "lucide-react";
import { Link } from "react-router-dom";

import kotanLogo from "@/assets/logo.svg";
import { useAuth } from "@/context/AuthContext";
import { ROL_LABELS } from "@/types";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { SidebarBrand, SidebarNav, SidebarUserFooter } from "@/components/layout/Sidebar";
import { LiveClock } from "@/components/layout/LiveClock";
import { ThemeToggle } from "@/components/layout/ThemeToggle";

export function Navbar() {
  const { usuario, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const iniciales = usuario?.nombre
    ? usuario.nombre
        .split(" ")
        .map((parte) => parte[0])
        .slice(0, 2)
        .join("")
        .toUpperCase()
    : "K";

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2.5 border-b bg-background/95 px-3 sm:px-4 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      {/* Botón de Menú Hamburguesa Móvil */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden h-9 w-9 rounded-lg text-foreground hover:bg-accent"
          onClick={() => setMobileOpen(true)}
        >
          <Menu className="h-5 w-5" />
          <span className="sr-only">Abrir menú</span>
        </Button>

        {/* Brand en Móvil cuando la barra superior se muestra */}
        <Link to="/" className="flex items-center gap-2 md:hidden">
          <img src={kotanLogo} alt="KOTAN" className="h-7 w-7 object-contain rounded-full shadow-xs" />
          <span className="font-black text-sm tracking-tight text-foreground">KOTAN</span>
        </Link>

        {/* Contenido del Drawer Móvil Adaptado */}
        <SheetContent
          side="left"
          className="w-[85vw] max-w-[320px] bg-sidebar p-0 text-sidebar-foreground flex flex-col h-full overflow-hidden border-r shadow-2xl"
        >
          <SheetTitle className="sr-only">Menú de navegación KOTAN Fleet</SheetTitle>
          <SidebarBrand className="pr-12" />
          <SidebarNav onNavigate={() => setMobileOpen(false)} />
          <SidebarUserFooter onLogout={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex-1" />

      {/* Reloj en Vivo Verde KOTAN */}
      <div className="flex items-center">
        <LiveClock />
      </div>

      {/* Modo claro/oscuro */}
      <ThemeToggle />

      {/* Menú de Usuario / Perfil */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" className="flex items-center gap-2 px-2 h-9 rounded-lg hover:bg-accent">
            <Avatar className="h-7 w-7 ring-1 ring-border">
              <AvatarFallback className="text-xs font-bold bg-primary/10 text-primary">
                {iniciales}
              </AvatarFallback>
            </Avatar>
            <span className="hidden text-sm font-semibold sm:inline text-foreground">
              {usuario?.nombre ?? "Usuario"}
            </span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56 shadow-lg">
          <DropdownMenuLabel>
            <p className="text-sm font-semibold">{usuario?.nombre}</p>
            <p className="text-xs font-normal text-muted-foreground">{usuario ? ROL_LABELS[usuario.rol] : ""}</p>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled className="text-xs">
            <UserIcon className="h-3.5 w-3.5 mr-2" />
            Mi cuenta
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => logout()} className="text-xs text-rose-600 dark:text-rose-400 focus:text-rose-600 focus:bg-rose-500/10">
            <LogOut className="h-3.5 w-3.5 mr-2" />
            Cerrar sesión
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}
