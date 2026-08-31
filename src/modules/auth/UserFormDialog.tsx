import { useEffect, useState, type FormEvent } from "react";
import { Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { CampoError, propsInvalido } from "@/components/common/CampoError";
import { ConfirmarDescarte } from "@/components/common/ConfirmarDescarte";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  actualizarUsuarioPerfil,
  crearUsuarioCompleto,
  enviarCorreoRestablecerPassword,
  type EditarUsuarioFormData,
} from "@/services/usuarioService";
import { useCierreSeguro } from "@/hooks/useCierreSeguro";
import { useErroresCampo } from "@/hooks/useErroresCampo";
import { isValidCorreo } from "@/utils/validators";
import { modulosDeUsuario } from "@/utils/permisos";
import { MODULOS_APP, MODULOS_POR_DEFECTO_ROL, MODULO_LABELS, ROL_LABELS, type ModuloApp, type RolUsuario, type Usuario } from "@/types";

const ROLES: RolUsuario[] = ["ADMIN", "OPERADOR_CABINA", "TECNICO"];

/** Los tres campos de texto que se pueden marcar en rojo. */
type CampoUsuario = "nombre" | "correo" | "password";

/** Cómo se llama cada campo en el aviso, para poder nombrarlo en vez de decir «el marcado en rojo». */
const ETIQUETAS_CAMPO: Record<CampoUsuario, string> = {
  nombre: "el nombre completo",
  correo: "el correo",
  password: "la contraseña temporal",
};

/** Contraseña aleatoria de un solo uso para cuando se opta por "enviar correo" — nadie la ve ni la
 *  necesita, la persona establece la suya propia desde el enlace del correo. */
function generarPasswordDescartable(): string {
  return `${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 6).toUpperCase()}!9`;
}

/** Contraseña temporal legible para cuando el Admin prefiere capturarla/comunicarla él mismo —
 *  evita caracteres ambiguos (I/l/1, O/0) para que se pueda dictar o escribir a mano sin errores. */
function generarPasswordLegible(): string {
  const alfabeto = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  let resultado = "";
  for (let i = 0; i < 10; i++) resultado += alfabeto[Math.floor(Math.random() * alfabeto.length)];
  return resultado;
}

interface FormState {
  nombre: string;
  correo: string;
  password: string;
  enviarCorreoPassword: boolean;
  rol: RolUsuario;
  modulosPermitidos: ModuloApp[];
  activo: boolean;
}

const VACIO: FormState = {
  nombre: "",
  correo: "",
  password: "",
  enviarCorreoPassword: true,
  rol: "OPERADOR_CABINA",
  modulosPermitidos: MODULOS_POR_DEFECTO_ROL.OPERADOR_CABINA,
  activo: true,
};

interface UserFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null = dando de alta una cuenta nueva; un Usuario = editándola. */
  usuario: Usuario | null;
  /** uid de la cuenta con la que está trabajando el Admin ahora mismo — para bloquear que se
   *  quite el rol de Admin o desactive su propia cuenta por accidente (se quedaría sin forma de
   *  deshacerlo). */
  uidActual?: string;
  onSaved?: () => void;
}

export function UserFormDialog({ open, onOpenChange, usuario, uidActual, onSaved }: UserFormDialogProps) {
  const [form, setForm] = useState<FormState>(VACIO);
  const [guardando, setGuardando] = useState(false);
  /** true en cuanto la persona toca cualquier campo. Es lo que decide si preguntar al salir. */
  const [tocado, setTocado] = useState(false);
  const { errores, mostrar, limpiar, limpiarTodos } = useErroresCampo<CampoUsuario>();
  const esEdicion = !!usuario;
  const esUnoMismo = esEdicion && usuario.uid === uidActual;

  useEffect(() => {
    if (!open) return;
    setTocado(false);
    limpiarTodos();
    if (usuario) {
      setForm({
        nombre: usuario.nombre,
        correo: usuario.correo,
        password: "",
        enviarCorreoPassword: true,
        rol: usuario.rol,
        modulosPermitidos: modulosDeUsuario(usuario),
        activo: usuario.activo,
      });
    } else {
      setForm(VACIO);
    }
  }, [open, usuario, limpiarTodos]);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setTocado(true);
    limpiar(key as CampoUsuario);
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function cambiarRol(nuevoRol: RolUsuario) {
    // Cambiar de rol reinicia los módulos a los que le tocan por defecto a ese rol — el Admin
    // puede volver a ajustarlos manualmente después. Evita combinaciones raras como un Técnico
    // que se quedó con "Reportes" marcado de cuando era Operador de cabina.
    setForm((prev) => ({ ...prev, rol: nuevoRol, modulosPermitidos: MODULOS_POR_DEFECTO_ROL[nuevoRol] }));
  }

  function toggleModulo(modulo: ModuloApp, marcado: boolean) {
    setForm((prev) => ({
      ...prev,
      modulosPermitidos: marcado ? [...prev.modulosPermitidos, modulo] : prev.modulosPermitidos.filter((m) => m !== modulo),
    }));
  }

  /** Devuelve TODOS los problemas de una vez, no el primero. */
  function validar() {
    const err: Partial<Record<CampoUsuario, string>> = {};
    if (!form.nombre.trim()) err.nombre = "El nombre es obligatorio.";
    if (!esEdicion) {
      if (!form.correo.trim()) err.correo = "El correo es obligatorio.";
      else if (!isValidCorreo(form.correo)) err.correo = "Ese correo no parece válido.";
      if (!form.enviarCorreoPassword && form.password.trim().length < 6) {
        err.password = "Al menos 6 caracteres.";
      }
    }
    return err;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const err = validar();
    if (mostrar(err)) {
      const campos = Object.keys(err);
      toast.error(
        campos.length === 1
          ? `Falta corregir: ${ETIQUETAS_CAMPO[campos[0] as CampoUsuario] ?? campos[0]}.`
          : `Faltan ${campos.length} campos por corregir.`,
      );
      return;
    }
    limpiarTodos();

    setGuardando(true);
    try {
      if (esEdicion && usuario) {
        const datos: EditarUsuarioFormData = {
          nombre: form.nombre,
          rol: form.rol,
          modulosPermitidos: form.modulosPermitidos,
          activo: form.activo,
        };
        await actualizarUsuarioPerfil(usuario.uid, datos);
        toast.success("Usuario actualizado.");
      } else if (form.enviarCorreoPassword) {
        await crearUsuarioCompleto({
          nombre: form.nombre,
          correo: form.correo,
          password: generarPasswordDescartable(),
          rol: form.rol,
          modulosPermitidos: form.modulosPermitidos,
        });
        try {
          await enviarCorreoRestablecerPassword(form.correo);
          toast.success("Usuario creado. Le enviamos un correo para que establezca su contraseña.");
        } catch (correoError) {
          console.error(correoError);
          toast.error("El usuario se creó, pero no se pudo enviar el correo de contraseña. Usa \"Enviar correo\" desde su fila en la lista.");
        }
      } else {
        await crearUsuarioCompleto({
          nombre: form.nombre,
          correo: form.correo,
          password: form.password,
          rol: form.rol,
          modulosPermitidos: form.modulosPermitidos,
        });
        toast.success("Usuario creado.");
      }
      onOpenChange(false);
      onSaved?.();
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : "No se pudo guardar el usuario.");
    } finally {
      setGuardando(false);
    }
  }

  const guarda = useCierreSeguro(tocado && !guardando, onOpenChange);

  return (
    <Dialog open={open} onOpenChange={guarda.alCambiarApertura}>
      <DialogContent className="sm:max-w-xl"
        // Al abrir, el foco va al primer campo real y no al botón de cerrar.
        onOpenAutoFocus={(evento) => {
          evento.preventDefault();
          document.getElementById("nombre")?.focus();
        }}
      >
        <form onSubmit={handleSubmit} noValidate>
          <DialogHeader>
            <DialogTitle>{esEdicion ? "Editar usuario" : "Nuevo usuario"}</DialogTitle>
            <DialogDescription>
              {esEdicion
                ? "Ajusta su rol, los módulos que puede ver, o desactiva su cuenta."
                : "Crea el acceso y define qué puede ver esta persona en el sistema."}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="nombre">Nombre completo *</Label>
                <Input
                  id="nombre"
                  value={form.nombre}
                  onChange={(e) => update("nombre", e.target.value)}
                  placeholder="Nombre y apellidos"
                  {...propsInvalido("nombre", errores.nombre)}
                />
                <CampoError campo="nombre" mensaje={errores.nombre} />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="correo">Correo {!esEdicion && "*"}</Label>
                <Input
                  id="correo"
                  type="email"
                  value={form.correo}
                  onChange={(e) => update("correo", e.target.value)}
                  placeholder="persona@kotan.com"
                  disabled={esEdicion}
                  {...propsInvalido("correo", errores.correo)}
                />
                <CampoError campo="correo" mensaje={errores.correo} />
                {esEdicion && (
                  <p className="text-xs text-muted-foreground">
                    El correo no se puede cambiar desde aquí. Si es incorrecto, desactiva esta cuenta y crea una nueva.
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="rol">Rol</Label>
                <Select value={form.rol} onValueChange={(v) => cambiarRol(v as RolUsuario)} disabled={esUnoMismo}>
                  <SelectTrigger id="rol">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ROLES.map((r) => (
                      <SelectItem key={r} value={r}>
                        {ROL_LABELS[r]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {esEdicion && (
                <div className="space-y-1.5">
                  <Label htmlFor="activo">Estatus</Label>
                  <Select value={form.activo ? "true" : "false"} onValueChange={(v) => update("activo", v === "true")} disabled={esUnoMismo}>
                    <SelectTrigger id="activo">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="true">Activo</SelectItem>
                      <SelectItem value="false">Inactivo</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              {esUnoMismo && (
                <p className="text-xs text-muted-foreground sm:col-span-2">
                  No puedes cambiar tu propio rol ni desactivar tu cuenta — pídeselo a otro Admin si hace falta.
                </p>
              )}
            </div>

            <div className="space-y-2" role="group" aria-labelledby="modulos-label">
              <Label id="modulos-label">Módulos que puede ver</Label>
              <p className="text-xs text-muted-foreground">
                Además de esto, el Dashboard siempre es visible, y "Usuarios" solo lo ve el rol Admin. Cambiar el rol arriba reinicia esta
                selección a lo típico para ese rol — puedes ajustarla después.
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {MODULOS_APP.map((modulo) => (
                  <label
                    key={modulo}
                    htmlFor={`modulo-${modulo}`}
                    className="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-accent"
                  >
                    <Checkbox
                      id={`modulo-${modulo}`}
                      checked={form.modulosPermitidos.includes(modulo)}
                      onCheckedChange={(marcado) => toggleModulo(modulo, marcado)}
                    />
                    {MODULO_LABELS[modulo]}
                  </label>
                ))}
              </div>
            </div>

            {!esEdicion && (
              <div className="space-y-2 rounded-md border p-3" role="group" aria-labelledby="contrasena-label">
                <Label id="contrasena-label">Contraseña</Label>
                <div className="flex flex-col gap-2 text-sm">
                  <label className="flex cursor-pointer items-center gap-2">
                    <Checkbox checked={form.enviarCorreoPassword} onCheckedChange={(v) => update("enviarCorreoPassword", v)} />
                    Enviarle un correo para que la establezca ella misma (recomendado)
                  </label>
                  <label className="flex cursor-pointer items-center gap-2">
                    <Checkbox checked={!form.enviarCorreoPassword} onCheckedChange={(v) => update("enviarCorreoPassword", !v)} />
                    Definir yo una contraseña temporal
                  </label>
                </div>

                {!form.enviarCorreoPassword && (
                  <div className="flex items-end gap-2 pt-1">
                    <div className="flex-1 space-y-1.5">
                      <Label htmlFor="password">Contraseña temporal *</Label>
                      <Input
                        id="password"
                        value={form.password}
                        onChange={(e) => update("password", e.target.value)}
                        placeholder="Mínimo 6 caracteres"
                        {...propsInvalido("password", errores.password)}
                      />
                      <CampoError campo="password" mensaje={errores.password} />
                    </div>
                    <Button type="button" variant="outline" onClick={() => update("password", generarPasswordLegible())}>
                      Generar
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      disabled={!form.password}
                      onClick={() => {
                        navigator.clipboard.writeText(form.password).catch((err) => console.error(err));
                        toast.success("Contraseña copiada.");
                      }}
                    >
                      <Copy className="h-4 w-4" />
                      <span className="sr-only">Copiar</span>
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={guardando}>
              Cancelar
            </Button>
            <Button type="submit" disabled={guardando}>
              {guardando && <Loader2 className="h-4 w-4 animate-spin" />}
              {esEdicion ? "Guardar cambios" : "Crear usuario"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>

      <ConfirmarDescarte
        open={guarda.confirmandoDescarte}
        onOpenChange={guarda.setConfirmandoDescarte}
        onDescartar={guarda.descartar}
        que="los datos de la cuenta"
      />
    </Dialog>
  );
}
