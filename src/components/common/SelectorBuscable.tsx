import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Check, ChevronDown, Search } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * Un selector con buscador: se ve como un Select normal, pero al abrirlo aparece un campo de
 * búsqueda que filtra la lista mientras escribes (sin distinguir acentos ni mayúsculas).
 *
 * POR QUÉ EXISTE: el catálogo de marcas tiene 53 renglones y el Select de Radix solo permite
 * recorrerlos con la rueda o con el "typeahead" invisible (escribir rápido con la lista abierta),
 * que nadie descubre. Petición del paso 39: «un estilo buscador de marcas y también de modelos,
 * y en año igual, que te lo autocomplete».
 *
 * POR QUÉ ESTÁ HECHO SOBRE @radix-ui/react-dialog Y NO SOBRE OTRA COSA:
 * - Un input dentro del Select o del DropdownMenu de Radix no funciona: su typeahead se roba las
 *   teclas y les mueve el foco a los items mientras escribes.
 * - El Popover de Radix (lo que usa shadcn para su combobox, junto con cmdk) NO está instalado, y
 *   la regla del proyecto es cero dependencias nuevas.
 * - Un portal hecho a mano pelea con el diálogo padre: su FocusScope regresa el foco de un jalón y
 *   su DismissableLayer interpreta el clic en el panel como "clic afuera" y cierra el formulario.
 * - Un Dialog de Radix anidado compone todo eso gratis: se apila sobre el diálogo del formulario,
 *   Escape y el clic afuera cierran SOLO el panel, el foco entra al buscador al abrir y regresa al
 *   campo al cerrar. Solo se le quita el fondo oscuro y se posiciona junto al campo, medido con
 *   getBoundingClientRect al abrir (el fondo no se mueve mientras tanto: el modal bloquea el
 *   scroll, así que no hay que perseguir el ancla).
 */

/** Una opción con identidad propia: se guarda `valor` (un id), se muestra `etiqueta`, y `detalle`
 *  es la segunda línea gris (la empresa del cliente, el modelo del GPS…). También se busca en él. */
export interface OpcionSelector {
  valor: string;
  etiqueta: string;
  detalle?: string;
}

export interface SelectorBuscableProps {
  /** id del botón — es lo que empareja la etiqueta (`htmlFor`) con el campo. */
  id: string;
  valor: string;
  /** Strings puros (marca, año: el valor ES la etiqueta) u opciones {valor, etiqueta, detalle}
   *  (clientes, vehículos, GPS: se guarda el id pero se muestra y se busca el nombre). */
  opciones: readonly (string | OpcionSelector)[];
  /**
   * `textoBuscado` llega SOLO cuando se eligió una opción fija (u «Otra…») sin ninguna
   * coincidencia en la lista: si alguien escribe «Tesla», no encuentra nada y elige «Otra marca»,
   * eso que escribió se puede pasar directo al campo libre para que no lo teclee dos veces.
   * En cualquier otro caso va vacío.
   */
  onCambio: (valor: string, textoBuscado: string) => void;
  placeholder: string;
  /** Renglones anclados al final, visibles aunque el filtro no deje nada («Sin chip»,
   *  «＋ Registrar una línea nueva…»). Se pintan con separador y en color de marca. */
  opcionesFijas?: readonly OpcionSelector[];
  /** Azúcar para el caso más común: UNA opción de escape («Otra marca (escribir)»). */
  opcionOtra?: string;
  textoVacio?: string;
  disabled?: boolean;
  /** "numeric" abre el teclado numérico del celular (para Año). */
  inputMode?: "text" | "numeric";
  /** Clases extra del botón (normalmente `SELECT_CLS`). */
  className?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}

/** Compara ignorando mayúsculas y acentos: «leon» encuentra «León». */
const normaliza = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}+/gu, "");

/** Espejo de las clases de SelectTrigger (select.tsx) — el botón debe verse idéntico a un Select. */
const TRIGGER_CLS =
  "flex h-11 w-full items-center justify-between whitespace-nowrap rounded-md border border-input sm:h-10 bg-transparent px-3 py-2 text-sm shadow-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1 focus:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50";

interface Posicion {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  /** Altura máxima de la LISTA (el buscador de arriba no cuenta aquí). */
  maxAltura: number;
}

export function SelectorBuscable({
  id,
  valor,
  opciones,
  onCambio,
  placeholder,
  opcionesFijas,
  opcionOtra,
  textoVacio = "Nada coincide con la búsqueda.",
  disabled,
  inputMode = "text",
  className,
  ...aria
}: SelectorBuscableProps) {
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState("");
  const [resaltada, setResaltada] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listaRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<Posicion | null>(null);

  /** Todo se maneja por dentro como {valor, etiqueta, detalle} — el string puro se envuelve. */
  const items = useMemo(
    () => opciones.map((op) => (typeof op === "string" ? { valor: op, etiqueta: op } : op)),
    [opciones],
  );
  const fijas = useMemo<OpcionSelector[]>(
    () => [...(opcionesFijas ?? []), ...(opcionOtra ? [{ valor: opcionOtra, etiqueta: opcionOtra }] : [])],
    [opcionesFijas, opcionOtra],
  );
  const coincidencias = useMemo(() => {
    const q = normaliza(texto.trim());
    return q ? items.filter((op) => normaliza(op.etiqueta + " " + (op.detalle ?? "")).includes(q)) : items;
  }, [texto, items]);
  /** Lo que de verdad se pinta: las coincidencias más los renglones fijos al final. */
  const filas = [...coincidencias, ...fijas];

  /** Lo que enseña el botón: la etiqueta del valor elegido. Si el valor no está en ninguna lista
   *  (un dato viejo fuera de catálogo), se enseña tal cual — feo pero honesto, nunca en blanco. */
  const etiquetaValor = valor ? ([...items, ...fijas].find((op) => op.valor === valor)?.etiqueta ?? valor) : "";

  function alCambiarApertura(siguiente: boolean) {
    if (siguiente && triggerRef.current) {
      const r = triggerRef.current.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const width = Math.min(Math.max(r.width, 240), vw - 16);
      const left = Math.min(Math.max(r.left, 8), vw - width - 8);
      const espacioAbajo = vh - r.bottom;
      // Abajo salvo que no quepa NI un panel corto y arriba haya más lugar que abajo.
      if (espacioAbajo >= 200 || espacioAbajo >= r.top) {
        setPos({ top: r.bottom + 6, left, width, maxAltura: Math.max(120, Math.min(320, espacioAbajo - 60)) });
      } else {
        setPos({ bottom: vh - r.top + 6, left, width, maxAltura: Math.max(120, Math.min(320, r.top - 60)) });
      }
      setTexto("");
      setResaltada(0);
    }
    setAbierto(siguiente);
  }

  // Si cambia el tamaño de la ventana (girar el celular, p. ej.) el ancla medida ya no vale:
  // mejor cerrar que quedar flotando en el lugar equivocado.
  useEffect(() => {
    if (!abierto) return;
    const cerrar = () => setAbierto(false);
    window.addEventListener("resize", cerrar);
    return () => window.removeEventListener("resize", cerrar);
  }, [abierto]);

  function elegir(op: OpcionSelector) {
    const esFija = fijas.some((f) => f.valor === op.valor);
    onCambio(op.valor, esFija && coincidencias.length === 0 ? texto.trim() : "");
    setAbierto(false);
  }

  function mover(delta: number) {
    if (filas.length === 0) return;
    const siguiente = Math.min(Math.max(resaltada + delta, 0), filas.length - 1);
    setResaltada(siguiente);
    listaRef.current?.querySelector(`[data-indice="${siguiente}"]`)?.scrollIntoView({ block: "nearest" });
  }

  function onTecla(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      mover(1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      mover(-1);
    } else if (e.key === "Home" && filas.length > 0) {
      e.preventDefault();
      mover(-filas.length);
    } else if (e.key === "End" && filas.length > 0) {
      e.preventDefault();
      mover(filas.length);
    } else if (e.key === "Enter") {
      // preventDefault SIEMPRE: sin esto el Enter llegaría al <form> de abajo y lo enviaría.
      e.preventDefault();
      const fila = filas[Math.min(resaltada, filas.length - 1)];
      if (fila) elegir(fila);
    } else if (e.key === "Tab") {
      setAbierto(false);
    }
    // Escape lo maneja el Dialog: cierra solo este panel, no el formulario.
  }

  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        id={id}
        disabled={disabled}
        data-selector-buscable=""
        onClick={() => alCambiarApertura(true)}
        aria-haspopup="listbox"
        aria-expanded={abierto}
        className={cn(TRIGGER_CLS, className)}
        {...aria}
      >
        <span className={cn("line-clamp-1 text-left", !etiquetaValor && "text-muted-foreground")}>{etiquetaValor || placeholder}</span>
        <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
      </button>

      <DialogPrimitive.Root open={abierto} onOpenChange={alCambiarApertura}>
        <DialogPrimitive.Portal>
          {/* Sin Overlay a propósito: el modal ya bloquea lo de afuera y un fondo oscuro haría
              sentir esto como "otra ventana" en vez de como el desplegable del campo. */}
          <DialogPrimitive.Content
            aria-describedby={undefined}
            /* Sin esto el foco caía en <body> al cerrar (los FocusScope anidados —este panel dentro
               del diálogo del formulario— no adivinan solos); medido en navegador real. Con el foco
               de vuelta en el campo, Escape+Tab sigue el orden del formulario, como en un Select. */
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              triggerRef.current?.focus();
            }}
            className="fixed z-popover flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-popover text-popover-foreground shadow-lg outline-none duration-rapida ease-out data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 dark:border-slate-800"
            style={{ top: pos?.top, bottom: pos?.bottom, left: pos?.left, width: pos?.width }}
          >
            <DialogPrimitive.Title className="sr-only">{placeholder}</DialogPrimitive.Title>
            <div className="flex items-center gap-2 border-b border-slate-100 px-3 dark:border-slate-800">
              <Search className="h-4 w-4 shrink-0 text-slate-400" />
              {/* El foco cae aquí solo (es lo primero enfocable del diálogo): abrir y escribir. */}
              <input
                value={texto}
                onChange={(e) => {
                  const q = normaliza(e.target.value.trim());
                  const hayCoincidencias = !q || items.some((op) => normaliza(op.etiqueta + " " + (op.detalle ?? "")).includes(q));
                  setTexto(e.target.value);
                  // Sin coincidencias, el resaltado cae en el ÚLTIMO renglón fijo — el de acción
                  // («Otra marca…», «Registrar una línea nueva…»), que por convención va al final.
                  // Si cayera en el primero, con Color el Enter elegía «Sin especificar» y LIMPIABA
                  // el campo en vez de heredar lo escrito (lo destapó la prueba del paso 42).
                  setResaltada(hayCoincidencias ? 0 : Math.max(0, fijas.length - 1));
                }}
                onKeyDown={onTecla}
                inputMode={inputMode}
                placeholder="Escribe para buscar…"
                autoComplete="off"
                role="combobox"
                aria-expanded="true"
                aria-controls={`${id}-lista`}
                aria-activedescendant={filas.length > 0 ? `${id}-op-${Math.min(resaltada, filas.length - 1)}` : undefined}
                aria-autocomplete="list"
                className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
            </div>
            <div
              ref={listaRef}
              role="listbox"
              id={`${id}-lista`}
              aria-label={placeholder}
              className="overflow-y-auto p-1 overscroll-contain"
              style={{ maxHeight: pos?.maxAltura }}
            >
              {coincidencias.length === 0 && (
                <p className="px-3 py-2.5 text-[12.5px] text-muted-foreground">{textoVacio}</p>
              )}
              {filas.map((op, i) => {
                const esFija = i >= coincidencias.length;
                const esPrimeraFija = i === coincidencias.length;
                const indiceVisible = Math.min(resaltada, filas.length - 1);
                return (
                  <div
                    key={op.valor}
                    id={`${id}-op-${i}`}
                    data-indice={i}
                    role="option"
                    aria-selected={op.valor === valor}
                    onClick={() => elegir(op)}
                    onMouseEnter={() => setResaltada(i)}
                    className={cn(
                      "relative flex cursor-pointer select-none flex-col items-start rounded-lg py-2 pl-8 pr-3 text-[13.5px]",
                      i === indiceVisible && "bg-accent text-accent-foreground",
                      esFija && "font-medium text-primary",
                      esPrimeraFija && "mt-1 border-t border-slate-100 pt-2 dark:border-slate-800",
                    )}
                  >
                    {op.valor === valor && (
                      <span className="absolute left-2 top-2.5 flex h-3.5 w-3.5 items-center justify-center">
                        <Check className="h-4 w-4" />
                      </span>
                    )}
                    <span className="line-clamp-1">{op.etiqueta}</span>
                    {op.detalle && <span className="line-clamp-1 text-[11.5px] font-normal text-muted-foreground">{op.detalle}</span>}
                  </div>
                );
              })}
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  );
}
