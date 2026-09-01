import { useEffect, useMemo, useState } from "react";
import { Loader2, Mail, Pencil, Plus, Power, PowerOff, Search } from "lucide-react";
import { toast } from "sonner";

import { CargandoKotan } from "@/components/common/CargandoKotan";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { PageContainer } from "@/components/layout/PageContainer";
import { Badge } from "@/components/ui/badge";
import { BadgeEstatus } from "@/components/common/BadgeEstatus";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/context/AuthContext";
import { UserFormDialog } from "@/modules/auth/UserFormDialog";
import { enviarCorreoRestablecerPassword, setActivoUsuario, subscribeUsuarios } from "@/services/usuarioService";
import { formatFechaHora } from "@/utils/format";
import { modulosDeUsuario } from "@/utils/permisos";
import { incluyeTexto, normalizarTexto } from "@/utils/format";
import { MODULO_LABELS, ROL_LABELS, type RolUsuario, type Usuario } from "@/types";

type FiltroRol = "Todos" | RolUsuario;
type FiltroEstatus = "Todos" | "Activo" | "Inactivo";

const ROL_BADGE: Record<RolUsuario, "default" | "secondary" | "outline"> = {
  ADMIN: "default",
  OPERADOR_CABINA: "secondary",
  TECNICO: "outline",
};

export default function UsersAdminPage() {
  const { usuario: usuarioActual } = useAuth();

  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [cargando, setCargando] = useState(true);
  const [busqueda, setBusqueda] = useState("");
  const [filtroRol, setFiltroRol] = useState<FiltroRol>("Todos");
  const [filtroEstatus, setFiltroEstatus] = useState<FiltroEstatus>("Todos");
  const [correosEnviando, setCorreosEnviando] = useState<Set<string>>(new Set());

  const [dialogAbierto, setDialogAbierto] = useState(false);
  const [usuarioEditando, setUsuarioEditando] = useState<Usuario | null>(null);
  /** Desactivar deja a alguien fuera del sistema al instante. Reactivar no le hace daño a nadie, así
   *  que solo se pregunta al desactivar — la fricción se pone donde está la consecuencia. */
  const [usuarioParaDesactivar, setUsuarioParaDesactivar] = useState<Usuario | null>(null);
  const [cambiandoActivo, setCambiandoActivo] = useState(false);

  useEffect(() => {
    const unsub = subscribeUsuarios(
      (data) => {
        setUsuarios(data);
        setCargando(false);
      },
      (error) => {
        console.error(error);
        toast.error("No se pudo cargar la lista de usuarios.");
        setCargando(false);
      },
    );
    return unsub;
  }, []);

  const usuariosFiltrados = useMemo(() => {
    const texto = normalizarTexto(busqueda);
    return usuarios.filter((u) => {
      if (filtroRol !== "Todos" && u.rol !== filtroRol) return false;
      if (filtroEstatus !== "Todos" && (u.activo ? "Activo" : "Inactivo") !== filtroEstatus) return false;
      if (!texto) return true;
      return incluyeTexto(u.nombre, texto) || incluyeTexto(u.correo, texto);
    });
  }, [usuarios, busqueda, filtroRol, filtroEstatus]);

  function abrirNuevo() {
    setUsuarioEditando(null);
    setDialogAbierto(true);
  }

  function abrirEditar(usuario: Usuario) {
    setUsuarioEditando(usuario);
    setDialogAbierto(true);
  }

  function pedirAlternarActivo(usuario: Usuario) {
    if (usuario.activo) {
      setUsuarioParaDesactivar(usuario);
      return;
    }
    void alternarActivo(usuario);
  }

  async function alternarActivo(usuario: Usuario) {
    setCambiandoActivo(true);
    try {
      await setActivoUsuario(usuario.uid, !usuario.activo);
      toast.success(usuario.activo ? `${usuario.nombre} fue desactivado.` : `${usuario.nombre} fue reactivado.`);
      setUsuarioParaDesactivar(null);
    } catch (error) {
      console.error(error);
      toast.error("No se pudo cambiar el estatus de la cuenta.");
    } finally {
      setCambiandoActivo(false);
    }
  }

  async function enviarCorreo(usuario: Usuario) {
    setCorreosEnviando((prev) => new Set(prev).add(usuario.uid));
    try {
      await enviarCorreoRestablecerPassword(usuario.correo);
      toast.success(`Le enviamos un correo a ${usuario.correo} para establecer su contraseña.`);
    } catch (error) {
      console.error(error);
      toast.error("No se pudo enviar el correo. Revisa tu conexión e intenta de nuevo.");
    } finally {
      setCorreosEnviando((prev) => {
        const siguiente = new Set(prev);
        siguiente.delete(usuario.uid);
        return siguiente;
      });
    }
  }

  return (
    <PageContainer
      title="Usuarios"
      description="Cuentas del equipo, roles y qué módulos puede ver cada persona."
      actions={
        <Button size="sm" onClick={abrirNuevo}>
          <Plus className="h-4 w-4" />
          Nuevo usuario
        </Button>
      }
    >
      <Card>
        <CardContent className="space-y-4 pt-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative sm:max-w-sm sm:flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} data-busqueda="" title="Atajo: tecla /" placeholder="Buscar por nombre o correo…" className="pl-9" />
            </div>
            <div className="flex gap-2">
              <Select value={filtroRol} onValueChange={(v) => setFiltroRol(v as FiltroRol)}>
                <SelectTrigger className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Todos">Todos los roles</SelectItem>
                  <SelectItem value="ADMIN">{ROL_LABELS.ADMIN}</SelectItem>
                  <SelectItem value="OPERADOR_CABINA">{ROL_LABELS.OPERADOR_CABINA}</SelectItem>
                  <SelectItem value="TECNICO">{ROL_LABELS.TECNICO}</SelectItem>
                </SelectContent>
              </Select>
              <Select value={filtroEstatus} onValueChange={(v) => setFiltroEstatus(v as FiltroEstatus)}>
                <SelectTrigger className="w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Todos">Todos</SelectItem>
                  <SelectItem value="Activo">Activos</SelectItem>
                  <SelectItem value="Inactivo">Inactivos</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="overflow-x-auto rounded-md border">
            {/* Nombre|Correo|Rol|Módulos|Estatus|Acciones -> móvil: Nombre|Estatus|Acciones */}
            <Table className="col-movil-2 col-movil-3 col-tableta-4 col-tableta-5">
              <TableHeader>
                <TableRow>
                  <TableHead>Nombre</TableHead>
                  <TableHead>Correo</TableHead>
                  <TableHead>Rol</TableHead>
                  <TableHead>Módulos</TableHead>
                  <TableHead>Último acceso</TableHead>
                  <TableHead>Estatus</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {cargando && (
                  <TableRow>
                    <TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                      <CargandoKotan tamano="sm" />
                    </TableCell>
                  </TableRow>
                )}
                {!cargando && usuariosFiltrados.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                      {busqueda ? "No hay usuarios que coincidan con la búsqueda." : "Aún no hay usuarios registrados."}
                    </TableCell>
                  </TableRow>
                )}
                {!cargando &&
                  usuariosFiltrados.map((u) => {
                    const esUnoMismo = u.uid === usuarioActual?.uid;
                    const enviandoCorreo = correosEnviando.has(u.uid);
                    return (
                      <TableRow key={u.uid}>
                        <TableCell className="text-sm font-medium">
                          {u.nombre}
                          {esUnoMismo && <span className="ml-1.5 text-xs font-normal text-muted-foreground">(tú)</span>}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">{u.correo}</TableCell>
                        <TableCell>
                          <Badge variant={ROL_BADGE[u.rol]}>{ROL_LABELS[u.rol]}</Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex max-w-[240px] flex-wrap gap-1">
                            {modulosDeUsuario(u).map((modulo) => (
                              <Badge key={modulo} variant="outline" className="text-[10px] font-normal">
                                {MODULO_LABELS[modulo]}
                              </Badge>
                            ))}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {u.ultimoLogin ? formatFechaHora(u.ultimoLogin) : "—"}
                        </TableCell>
                        <TableCell>
                          <BadgeEstatus texto={u.activo ? "Activo" : "Inactivo"} tono={u.activo ? "activo" : "inactivo"} />
                        </TableCell>
                        <TableCell className="text-right">
                          <Button variant="ghost" size="icon" onClick={() => enviarCorreo(u)} disabled={enviandoCorreo} title="Enviar correo de contraseña">
                            {enviandoCorreo ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
                            <span className="sr-only">Enviar correo de contraseña</span>
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => pedirAlternarActivo(u)}
                            disabled={esUnoMismo || cambiandoActivo}
                            title={esUnoMismo ? "No puedes desactivar tu propia cuenta" : u.activo ? "Desactivar" : "Reactivar"}
                          >
                            {u.activo ? <PowerOff className="h-4 w-4" /> : <Power className="h-4 w-4" />}
                            <span className="sr-only">{u.activo ? "Desactivar" : "Reactivar"}</span>
                          </Button>
                          <Button variant="ghost" size="icon" onClick={() => abrirEditar(u)} title="Editar">
                            <Pencil className="h-4 w-4" />
                            <span className="sr-only">Editar</span>
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <UserFormDialog open={dialogAbierto} onOpenChange={setDialogAbierto} usuario={usuarioEditando} uidActual={usuarioActual?.uid} />

      <ConfirmDialog
        open={!!usuarioParaDesactivar}
        onOpenChange={(abierto) => !abierto && setUsuarioParaDesactivar(null)}
        peligro
        titulo="Desactivar la cuenta"
        descripcion={
          <>
            <span className="font-semibold">{usuarioParaDesactivar?.nombre}</span> dejará de poder entrar a KOTAN Fleet
            de inmediato, incluso si ya tiene la sesión abierta.
          </>
        }
        aviso="No se borra nada: la cuenta se puede reactivar desde esta misma pantalla cuando haga falta."
        textoConfirmar="Sí, desactivar"
        cargando={cambiandoActivo}
        onConfirmar={() => usuarioParaDesactivar && void alternarActivo(usuarioParaDesactivar)}
      />
    </PageContainer>
  );
}
