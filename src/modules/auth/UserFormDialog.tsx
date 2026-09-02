import { useEffect, useState, type FormEvent } from "react";
import { Copy, KeyRound, Loader2, Mail, Save, User, UserCog, UserPlus, Camera } from "lucide-react";
import { toast } from "sonner";

import { AvatarUsuario } from "@/components/common/AvatarUsuario";
import { propsInvalido } from "@/components/common/CampoError";
import { ConfirmarDescarte } from "@/components/common/ConfirmarDescarte";
import {
  CabeceraDialogo,
  CampoFormulario,
  CAMPO_CLS,
  CAMPO_CON_ICONO_CLS,
  CAMPO_ERROR_CLS,
  PieFormulario,
  SeccionFormulario,
  SELECT_CLS,
} from "@/components/common/Formulario";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  actualizarUsuarioPerfil,
  setFotoPerfilUsuario,
  crearUsuarioCompleto,
  enviarCorreoRestablecerPassword,
  type EditarUsuarioFormData,
} from "@/services/usuarioService";
import { useCierreSeguro } from "@/hooks/useCierreSeguro";
import { generarMiniatura, MINIATURA_AVATAR } from "@/utils/imageCompression";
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
  /**
   * La foto se guarda APARTE del resto del formulario (paso 60): `actualizarUsuarioPerfil` manda
   * un update con nombre/rol/módulos/activo, y meter ahí la imagen obligaría a recomprimirla en
   * cada guardado aunque no se haya tocado. `fotoTocada` marca si de verdad cambió.
   */
  const [foto, setFoto] = useState<string | null>(null);
  const [fotoTocada, setFotoTocada] = useState(false);
  const [procesandoFoto, setProcesandoFoto] = useState(false);
  /** true en cuanto la persona toca cualquier campo. Es lo que decide si preguntar al salir. */
  const [tocado, setTocado] = useState(false);
  const { errores, mostrar, limpiar, limpiarTodos } = useErroresCampo<CampoUsuario>();
  const esEdicion = !!usuario;
  const esUnoMismo = esEdicion && usuario.uid === uidActual;

  useEffect(() => {
    if (!open) return;
    setTocado(false);
    limpiarTodos();
    setFotoTocada(false);
    setFoto(usuario?.fotoPerfilThumbUrl ?? null);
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
        if (fotoTocada) await setFotoPerfilUsuario(usuario.uid, foto);
        toast.success("Usuario actualizado.");
      } else if (form.enviarCorreoPassword) {
        const uidNuevo = await crearUsuarioCompleto({
          nombre: form.nombre,
          correo: form.correo,
          password: generarPasswordDescartable(),
          rol: form.rol,
          modulosPermitidos: form.modulosPermitidos,
        });
        if (foto) await setFotoPerfilUsuario(uidNuevo, foto);
        try {
          await enviarCorreoRestablecerPassword(form.correo);
          toast.success("Usuario creado. Le enviamos un correo para que establezca su contraseña.");
        } catch (correoError) {
          console.error(correoError);
          toast.error("El usuario se creó, pero no se pudo enviar el correo de contraseña. Usa \"Enviar correo\" desde su fila en la lista.");
        }
      } else {
        const uidNuevo = await crearUsuarioCompleto({
          nombre: form.nombre,
          correo: form.correo,
          password: form.password,
          rol: form.rol,
          modulosPermitidos: form.modulosPermitidos,
        });
        if (foto) await setFotoPerfilUsuario(uidNuevo, foto);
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
      <DialogContent
        className="w-[96vw] max-h-[96vh] overflow-y-auto rounded-2xl border-slate-200/90 p-6 shadow-2xl dark:border-slate-800 sm:max-w-2xl sm:rounded-3xl sm:p-7"
        // Al abrir, el foco va al primer campo real y no al botón de cerrar.
        onOpenAutoFocus={(evento) => {
          evento.preventDefault();
          document.getElementById("nombre")?.focus();
        }}
      >
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <CabeceraDialogo
            icono={esEdicion ? UserCog : UserPlus}
            titulo={esEdicion ? "Editar usuario" : "Nuevo usuario"}
            descripcion={
              esEdicion
                ? "Ajusta su rol, los módulos que puede ver, o desactiva su cuenta."
                : "Crea el acceso y define qué puede ver esta persona en el sistema."
            }
          />

          <div className="grid gap-4">
            {/* Foto de perfil (paso 60). Se comprime a 96×96 en el cliente ANTES de guardarla:
                lo que se sube son ~4 KB, no los 3 MB que salen de la cámara de un teléfono. */}
            <div className="flex items-center gap-4 rounded-xl border bg-muted/20 p-3">
              <AvatarUsuario nombre={form.nombre} foto={foto ?? undefined} tamano="lg" className="rounded-xl" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border bg-background px-3 text-xs font-medium transition-colors hover:bg-accent focus-within:ring-2 focus-within:ring-ring">
                  {procesandoFoto ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                  <span>{procesandoFoto ? "Procesando…" : foto ? "Cambiar foto" : "Elegir foto"}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    disabled={procesandoFoto || guardando}
                    onChange={async (e) => {
                      const archivo = e.target.files?.[0];
                      e.target.value = ""; // permite volver a elegir el MISMO archivo
                      if (!archivo) return;
                      setProcesandoFoto(true);
                      try {
                        const dataUrl = await new Promise<string>((listo, falla) => {
                          const lector = new FileReader();
                          lector.onload = () => listo(String(lector.result));
                          lector.onerror = () => falla(new Error("No se pudo leer el archivo."));
                          lector.readAsDataURL(archivo);
                        });
                        const mini = await generarMiniatura(dataUrl, MINIATURA_AVATAR);
                        setFoto(mini.dataUrl);
                        setFotoTocada(true);
                        setTocado(true);
                      } catch (error) {
                        console.error(error);
                        toast.error("No se pudo procesar esa imagen. Intenta con otra.");
                      } finally {
                        setProcesandoFoto(false);
                      }
                    }}
                  />
                </label>
                {foto && !procesandoFoto && (
                  <button
                    type="button"
                    onClick={() => {
                      setFoto(null);
                      setFotoTocada(true);
                      setTocado(true);
                    }}
                    className="block text-[11px] text-muted-foreground underline-offset-2 hover:text-destructive hover:underline"
                  >
                    Quitar foto
                  </button>
                )}
                <p className="text-[11px] text-muted-foreground">
                  JPG o PNG. Se recorta a un cuadro de 96 px para que la app siga siendo ligera.
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <CampoFormulario
                etiqueta="Nombre completo"
                htmlFor="nombre"
                icono={User}
                obligatorio
                error={errores.nombre}
                className="sm:col-span-2"
              >
                <Input
                  id="nombre"
                  value={form.nombre}
                  onChange={(e) => update("nombre", e.target.value)}
                  placeholder="Nombre y apellidos"
                  className={cn(CAMPO_CLS, CAMPO_CON_ICONO_CLS, errores.nombre && CAMPO_ERROR_CLS)}
                  autoComplete="off"
                  {...propsInvalido("nombre", errores.nombre)}
                />
              </CampoFormulario>

              <CampoFormulario
                etiqueta="Correo"
                htmlFor="correo"
                icono={Mail}
                obligatorio={!esEdicion}
                error={errores.correo}
                ayuda={
                  esEdicion
                    ? "El correo no se puede cambiar desde aquí. Si es incorrecto, desactiva esta cuenta y crea una nueva."
                    : undefined
                }
                className="sm:col-span-2"
              >
                <Input
                  id="correo"
                  type="email"
                  value={form.correo}
                  onChange={(e) => update("correo", e.target.value)}
                  placeholder="persona@kotan.com"
                  disabled={esEdicion}
                  className={cn(CAMPO_CLS, CAMPO_CON_ICONO_CLS, errores.correo && CAMPO_ERROR_CLS)}
                  autoComplete="off"
                  {...propsInvalido("correo", errores.correo)}
                />
              </CampoFormulario>

              <CampoFormulario etiqueta="Rol" htmlFor="rol">
                <Select value={form.rol} onValueChange={(v) => cambiarRol(v as RolUsuario)} disabled={esUnoMismo}>
                  <SelectTrigger id="rol" className={SELECT_CLS}>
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
              </CampoFormulario>

              {esEdicion && (
                <CampoFormulario etiqueta="Estatus" htmlFor="activo">
                  <Select value={form.activo ? "true" : "false"} onValueChange={(v) => update("activo", v === "true")} disabled={esUnoMismo}>
                    <SelectTrigger id="activo" className={SELECT_CLS}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="true">Activo</SelectItem>
                      <SelectItem value="false">Inactivo</SelectItem>
                    </SelectContent>
                  </Select>
                </CampoFormulario>
              )}

              {esUnoMismo && (
                <p className="text-xs text-muted-foreground sm:col-span-2">
                  No puedes cambiar tu propio rol ni desactivar tu cuenta — pídeselo a otro Admin si hace falta.
                </p>
              )}
            </div>

            <SeccionFormulario titulo="Módulos que puede ver">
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
            </SeccionFormulario>

            {!esEdicion && (
              <SeccionFormulario titulo="Contraseña">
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
                    <CampoFormulario
                      etiqueta="Contraseña temporal"
                      htmlFor="password"
                      icono={KeyRound}
                      obligatorio
                      error={errores.password}
                      className="flex-1"
                    >
                      <Input
                        id="password"
                        value={form.password}
                        onChange={(e) => update("password", e.target.value)}
                        placeholder="Mínimo 6 caracteres"
                        className={cn(CAMPO_CLS, CAMPO_CON_ICONO_CLS, errores.password && CAMPO_ERROR_CLS)}
                        autoComplete="new-password"
                        {...propsInvalido("password", errores.password)}
                      />
                    </CampoFormulario>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => update("password", generarPasswordLegible())}
                      className="h-10 shrink-0 rounded-xl text-xs font-medium"
                    >
                      Generar
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      disabled={!form.password}
                      aria-label="Copiar la contraseña temporal"
                      className="h-10 w-10 shrink-0 rounded-xl"
                      title="Copiar la contraseña"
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
              </SeccionFormulario>
            )}
          </div>

          <PieFormulario>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={guardando}
              className="h-10 rounded-xl px-4 text-xs font-medium"
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={guardando} className="h-10 gap-2 rounded-xl px-5 text-xs font-semibold">
              {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {esEdicion ? "Guardar cambios" : "Crear usuario"}
            </Button>
          </PieFormulario>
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
