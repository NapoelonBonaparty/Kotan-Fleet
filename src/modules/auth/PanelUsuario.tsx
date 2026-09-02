import { Check, Mail, Shield, ShieldCheck, X } from "lucide-react";

import { AvatarUsuario } from "@/components/common/AvatarUsuario";
import { DatoPanel, PanelDetalle, SeccionPanel } from "@/components/common/PanelDetalle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MODULO_LABELS, MODULOS_APP, ROL_LABELS, type Usuario } from "@/types";
import { modulosDeUsuario } from "@/utils/permisos";
import { formatFechaHora } from "@/utils/format";
import { cn } from "@/lib/utils";

/**
 * La ficha de una persona: quién es, qué rol tiene y —lo importante— a qué puede entrar (paso 60).
 *
 * ── QUÉ ARREGLA ──────────────────────────────────────────────────────────────────────────────
 * La tabla listaba los módulos concedidos como etiquetas sueltas. Con siete módulos eso es un
 * muro de badges por renglón, y sobre todo **no se puede ver lo que la persona NO tiene**: para
 * saber si a un operador le falta Finanzas había que acordarse de los siete de memoria y buscar
 * cuál no está. Aquí salen LOS SIETE, con palomita o tache. La pregunta «¿por qué no ve
 * Reportes?» se responde de un vistazo.
 *
 * Reusa `PanelDetalle`, el mismo panel lateral del expediente de clientes: se abre al lado sin
 * cerrar la lista, en móvil cubre con «Regresar», y el foco vuelve al botón que lo abrió.
 */
export function PanelUsuario({
  usuario,
  esUnoMismo,
  onCerrar,
  origenRef,
  onEditar,
  onEnviarCorreo,
}: {
  usuario: Usuario | null;
  esUnoMismo: boolean;
  onCerrar: () => void;
  origenRef?: React.RefObject<HTMLElement | null>;
  onEditar?: (u: Usuario) => void;
  onEnviarCorreo?: (u: Usuario) => void;
}) {
  if (!usuario) return null;

  const permitidos = new Set(modulosDeUsuario(usuario));

  return (
    <PanelDetalle
      abierto
      onCerrar={onCerrar}
      origenRef={origenRef}
      titulo={usuario.nombre}
      subtitulo={ROL_LABELS[usuario.rol] ?? usuario.rol}
      acciones={
        <>
          {onEditar && (
            <Button type="button" size="sm" onClick={() => onEditar(usuario)} className="h-10 flex-1 gap-1.5 text-xs">
              <Shield className="h-3.5 w-3.5" />
              Editar permisos
            </Button>
          )}
          {onEnviarCorreo && (
            <Button type="button" size="sm" variant="outline" onClick={() => onEnviarCorreo(usuario)} className="h-10 gap-1.5 text-xs">
              <Mail className="h-3.5 w-3.5" />
              Correo de contraseña
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-xl border bg-card p-3">
          <AvatarUsuario nombre={usuario.nombre} foto={usuario.fotoPerfilThumbUrl} tamano="lg" className="rounded-xl" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold">
              {usuario.nombre}
              {esUnoMismo && <span className="ml-1.5 text-xs font-normal text-muted-foreground">(tú)</span>}
            </p>
            <p className="truncate text-xs text-muted-foreground">{usuario.correo}</p>
            <div className="mt-1.5 flex flex-wrap gap-1">
              <Badge variant={usuario.rol === "ADMIN" ? "default" : "secondary"} className="text-[10px]">
                {ROL_LABELS[usuario.rol] ?? usuario.rol}
              </Badge>
              <Badge variant={usuario.activo ? "success" : "secondary"} className="text-[10px]">
                {usuario.activo ? "Activa" : "Desactivada"}
              </Badge>
            </div>
          </div>
        </div>

        <SeccionPanel id="acceso" icono={<ShieldCheck className="h-3.5 w-3.5" />} titulo="A qué puede entrar">
          {/* LOS SIETE módulos, no solo los concedidos: lo que falta es tan informativo como lo
              que sobra, y era justo lo que no se podía ver en la tabla. */}
          {MODULOS_APP.map((m) => {
            const tiene = permitidos.has(m);
            return (
              <div key={m} className="flex items-center justify-between gap-3 border-b border-dashed py-2 last:border-0">
                <span className={cn("text-sm", tiene ? "text-foreground" : "text-muted-foreground line-through decoration-muted-foreground/40")}>
                  {MODULO_LABELS[m]}
                </span>
                {tiene ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                    <Check className="h-3.5 w-3.5" aria-hidden />
                    Sí
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                    <X className="h-3.5 w-3.5" aria-hidden />
                    No
                  </span>
                )}
              </div>
            );
          })}
        </SeccionPanel>

        <SeccionPanel id="cuenta" icono={<Shield className="h-3.5 w-3.5" />} titulo="La cuenta">
          <DatoPanel etiqueta="Correo">
            <span className="break-all text-xs">{usuario.correo}</span>
          </DatoPanel>
          <DatoPanel etiqueta="Rol">{ROL_LABELS[usuario.rol] ?? usuario.rol}</DatoPanel>
          <DatoPanel etiqueta="Módulos" resaltado>
            {permitidos.size} de {MODULOS_APP.length}
          </DatoPanel>
          <DatoPanel etiqueta="Último acceso">{usuario.ultimoLogin ? formatFechaHora(usuario.ultimoLogin) : "Nunca ha entrado"}</DatoPanel>
          <DatoPanel etiqueta="Identificador">
            <span className="break-all font-mono text-[11px]">{usuario.uid}</span>
          </DatoPanel>
        </SeccionPanel>

        {/* El Dashboard no se puede quitar: es la pantalla de aterrizaje de todos. Decirlo evita
            que alguien lo busque en la lista de arriba y crea que hay un error. */}
        <p className="text-[11px] text-muted-foreground">
          El Dashboard siempre está disponible para todos. «Usuarios» depende solo del rol: lo ven los SuperAdmin.
        </p>
      </div>
    </PanelDetalle>
  );
}
