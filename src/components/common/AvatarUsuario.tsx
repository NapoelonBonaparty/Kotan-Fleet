import { cn } from "@/lib/utils";

/**
 * El avatar de una persona: su foto si la tiene, y si no sus iniciales (paso 60).
 *
 * Existe para que la foto se vea IGUAL en los cuatro lugares donde aparece —pie del menú, barra
 * superior, tabla de usuarios y su ficha— sin repetir cuatro veces el cálculo de iniciales y el
 * caso «no tiene foto». Antes cada sitio pintaba las iniciales a su manera.
 */
export function AvatarUsuario({
  nombre,
  foto,
  tamano = "md",
  className,
}: {
  nombre?: string;
  foto?: string;
  tamano?: "sm" | "md" | "lg";
  className?: string;
}) {
  const iniciales =
    nombre
      ?.trim()
      .split(/\s+/)
      .map((p) => p[0])
      .slice(0, 2)
      .join("")
      .toUpperCase() || "K";

  const medidas = { sm: "h-7 w-7 text-[10px]", md: "h-9 w-9 text-xs", lg: "h-16 w-16 text-lg" }[tamano];

  return (
    <div
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-primary/20 bg-primary/10 font-bold text-primary",
        medidas,
        className,
      )}
      // La foto es decorativa cuando el nombre ya está escrito al lado; cuando no, el alt lo dice.
      aria-hidden={!!nombre}
    >
      {foto ? <img src={foto} alt={nombre ? "" : "Foto de perfil"} className="h-full w-full object-cover" /> : <span>{iniciales}</span>}
    </div>
  );
}
