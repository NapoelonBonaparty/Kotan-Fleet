import { useMemo } from "react";

/**
 * Atajos para terminar un correo.
 *
 * POR QUÉ: capturar un correo a mano en un celular, en la calle y junto a un vehículo, es de lo más
 * lento y de lo que más errores mete del alta — y casi siempre termina en uno de media docena de
 * dominios. Escribiendo «juan.perez» aparecen los cuatro o cinco finales posibles y se elige con un
 * toque, sin arrobas ni puntos.
 *
 * NO es un `<datalist>` a propósito: en móvil el soporte es irregular y ahí es justo donde más falta
 * hace. Estos son botones normales, se ven siempre y funcionan igual en todos lados.
 */

/** Ordenados por lo que de verdad se usa en México. Se muestran máximo TRES: el campo es angosto y
    cada sugerencia ocupa su propio renglón, así que más empujaban el formulario hacia abajo mientras
    se escribe. Los tres primeros cubren la enorme mayoría. */
const DOMINIOS = ["gmail.com", "hotmail.com", "outlook.com", "yahoo.com.mx", "icloud.com", "live.com.mx"];

interface SugerenciasCorreoProps {
  valor: string;
  onElegir: (correo: string) => void;
  /** Se apaga mientras el formulario está bloqueado (guardando, o ya creado). */
  deshabilitado?: boolean;
}

export function SugerenciasCorreo({ valor, onElegir, deshabilitado }: SugerenciasCorreoProps) {
  const sugerencias = useMemo(() => {
    const limpio = valor.trim().toLowerCase();
    if (!limpio) return [];

    const arroba = limpio.indexOf("@");
    const usuario = arroba < 0 ? limpio : limpio.slice(0, arroba);
    // Sin nombre de usuario no hay nada que completar, y con espacios no es un correo.
    if (!usuario || /\s/.test(usuario)) return [];

    const dominioEscrito = arroba < 0 ? "" : limpio.slice(arroba + 1);
    // Ya está completo y es uno de los conocidos: no hay nada que ofrecer.
    if (DOMINIOS.includes(dominioEscrito)) return [];
    // Si ya escribió un dominio que no reconocemos y trae punto, es uno propio: no estorbar.
    if (dominioEscrito.includes(".") && !DOMINIOS.some((d) => d.startsWith(dominioEscrito))) return [];

    const candidatos = dominioEscrito ? DOMINIOS.filter((d) => d.startsWith(dominioEscrito)) : DOMINIOS;
    return candidatos.slice(0, 3).map((d) => `${usuario}@${d}`);
  }, [valor]);

  if (sugerencias.length === 0 || deshabilitado) return null;

  return (
    <div className="flex flex-wrap gap-1.5 pt-0.5">
      {sugerencias.map((correo) => (
        <button
          key={correo}
          type="button"
          // `tabIndex={-1}` para no meter seis paradas nuevas en el recorrido de tabulación: quien
          // navega con teclado ya está escribiendo el correo completo y esto solo le estorbaría.
          tabIndex={-1}
          onClick={() => onElegir(correo)}
          className="max-w-full truncate rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 transition-all hover:border-primary/40 hover:bg-primary/5 hover:text-primary active:scale-[0.97] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
        >
          {correo}
        </button>
      ))}
    </div>
  );
}
