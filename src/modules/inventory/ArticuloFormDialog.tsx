import { useEffect, useRef, useState } from "react";
import { Barcode, ImagePlus, Loader2, MapPin, Package, Save, Tag, Trash2 } from "lucide-react";
import { toast } from "sonner";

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
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { mensajeErrorFirestore } from "@/utils/erroresFirestore";
import { compressImageToDataUrl, generarMiniatura, MINIATURA_ARTICULO } from "@/utils/imageCompression";
import { useAuth } from "@/context/AuthContext";
import { useCierreSeguro } from "@/hooks/useCierreSeguro";
import { useErroresCampo } from "@/hooks/useErroresCampo";
import { actualizarArticulo, codigoArticuloExiste, crearArticulo } from "@/services/articuloService";
import {
  CATEGORIAS_ARTICULO,
  CATEGORIA_ARTICULO_LABELS,
  UNIDADES_ARTICULO,
  UNIDAD_ARTICULO_LABELS,
  type Articulo,
  type CategoriaArticulo,
  type UnidadArticulo,
} from "@/types";

interface ArticuloFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null = alta; un Articulo = edición. */
  articulo: Articulo | null;
  /** Código que viene de la pistola cuando se dispara sobre algo que no está dado de alta. */
  codigoInicial?: string;
  onSaved?: () => void;
}

type Campo = "nombre" | "codigo" | "minimo" | "existenciaInicial";

export function ArticuloFormDialog({ open, onOpenChange, articulo, codigoInicial, onSaved }: ArticuloFormDialogProps) {
  const { firebaseUser } = useAuth();
  const esEdicion = !!articulo;

  const [codigo, setCodigo] = useState("");
  const [nombre, setNombre] = useState("");
  const [categoria, setCategoria] = useState<CategoriaArticulo>("CABLE");
  const [unidad, setUnidad] = useState<UnidadArticulo>("PIEZA");
  const [minimo, setMinimo] = useState("");
  const [ubicacion, setUbicacion] = useState("");
  const [costoUnitario, setCostoUnitario] = useState("");
  const [existenciaInicial, setExistenciaInicial] = useState("");
  const [foto, setFoto] = useState<string | null>(null);
  const [procesandoFoto, setProcesandoFoto] = useState(false);
  const fotoInputRef = useRef<HTMLInputElement>(null);
  const [guardando, setGuardando] = useState(false);
  const [tocado, setTocado] = useState(false);

  const { errores, mostrar, limpiar, limpiarTodos } = useErroresCampo<Campo>();

  useEffect(() => {
    if (!open) return;
    setTocado(false);
    limpiarTodos();
    setCodigo(articulo?.codigo ?? codigoInicial ?? "");
    setNombre(articulo?.nombre ?? "");
    setCategoria(articulo?.categoria ?? "CABLE");
    setUnidad(articulo?.unidad ?? "PIEZA");
    setMinimo(articulo ? String(articulo.minimo) : "");
    setUbicacion(articulo?.ubicacion ?? "");
    setCostoUnitario(articulo?.costoUnitario != null ? String(articulo.costoUnitario) : "");
    setExistenciaInicial("");
    setFoto(articulo?.foto ?? null);
  }, [open, articulo, codigoInicial, limpiarTodos]);

  const guarda = useCierreSeguro(tocado && !guardando, onOpenChange);

  /** La foto se guarda como miniatura de 128 px DENTRO del documento: es lo que pinta la rejilla.
   *  No se conserva el original — la foto de un cable sirve para reconocerlo, no para documentarlo. */
  async function manejarFoto(file: File) {
    setProcesandoFoto(true);
    try {
      const completa = await compressImageToDataUrl(file);
      const mini = await generarMiniatura(completa.dataUrl, MINIATURA_ARTICULO);
      setFoto(mini.dataUrl);
      setTocado(true);
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : "No se pudo procesar la foto.");
    } finally {
      setProcesandoFoto(false);
    }
  }

  async function handleGuardar(e: React.FormEvent) {
    e.preventDefault();
    const err: Partial<Record<Campo, string>> = {};
    if (!nombre.trim()) err.nombre = "Escribe cómo se llama el artículo.";
    if (minimo && Number(minimo) < 0) err.minimo = "El mínimo no puede ser negativo.";
    if (!esEdicion && existenciaInicial && Number(existenciaInicial) < 0) {
      err.existenciaInicial = "La cantidad inicial no puede ser negativa.";
    }
    if (Object.keys(err).length > 0) {
      mostrar(err);
      return;
    }

    setGuardando(true);
    try {
      // El código de barras identifica la caja: si ya está dado de alta, se avisa en vez de duplicar.
      if (codigo.trim() && (await codigoArticuloExiste(codigo, articulo?.id))) {
        mostrar({ codigo: "Ya existe un artículo con ese código de barras." });
        return;
      }

      const datos = {
        codigo: codigo.trim() || undefined,
        nombre: nombre.trim(),
        categoria,
        unidad,
        minimo: minimo ? Number(minimo) : 0,
        ubicacion: ubicacion.trim() || undefined,
        costoUnitario: costoUnitario ? Number(costoUnitario) : undefined,
        foto,
      };

      if (articulo) {
        await actualizarArticulo(articulo.id, datos);
        toast.success("Artículo actualizado.");
      } else {
        await crearArticulo(datos, existenciaInicial ? Number(existenciaInicial) : 0, firebaseUser?.uid ?? null);
        toast.success("Artículo dado de alta.");
      }
      onOpenChange(false);
      onSaved?.();
    } catch (error) {
      console.error(error);
      toast.error(mensajeErrorFirestore(error, "guardar el artículo"));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={guarda.alCambiarApertura}>
      <DialogContent
        className="w-[96vw] max-h-[96vh] overflow-y-auto rounded-2xl border-slate-200/90 p-6 shadow-2xl dark:border-slate-800 sm:max-w-2xl sm:rounded-3xl sm:p-7"
        onOpenAutoFocus={(evento) => {
          evento.preventDefault();
          document.getElementById("articulo-nombre")?.focus();
        }}
      >
        <form onSubmit={handleGuardar} onInput={() => setTocado(true)} className="space-y-4" noValidate>
          <CabeceraDialogo
            icono={Package}
            titulo={esEdicion ? "Editar artículo" : "Nuevo artículo de consumo"}
            descripcion={
              esEdicion
                ? "La existencia no se edita aquí: se mueve con entradas, salidas o un ajuste por conteo."
                : "Cable, arneses, relés, antenas — todo lo que se gasta en una instalación."
            }
          />

          <div className="flex items-center gap-4">
            {/* La foto va primero y grande: en el almacén se reconoce un arnés de un vistazo mucho
                antes que leyendo «Arnés universal 6 vías». */}
            <button
              type="button"
              onClick={() => fotoInputRef.current?.click()}
              disabled={procesandoFoto}
              className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-dashed border-slate-300 bg-slate-50 text-slate-400 transition-all hover:border-primary/50 hover:text-primary disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900"
              aria-label={foto ? "Cambiar la foto del artículo" : "Agregar una foto del artículo"}
            >
              {procesandoFoto ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : foto ? (
                <img src={foto} alt="" className="h-full w-full object-cover" />
              ) : (
                <ImagePlus className="h-6 w-6" />
              )}
            </button>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Foto del artículo
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Opcional, pero es lo que hace que se encuentre rápido en la rejilla.
              </p>
              {foto && (
                <button
                  type="button"
                  onClick={() => {
                    setFoto(null);
                    setTocado(true);
                  }}
                  className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-destructive hover:underline"
                >
                  <Trash2 className="h-3 w-3" />
                  Quitar la foto
                </button>
              )}
            </div>
            <input
              ref={fotoInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void manejarFoto(file);
              }}
            />
          </div>

          <CampoFormulario etiqueta="Nombre del artículo" htmlFor="articulo-nombre" icono={Tag} obligatorio error={errores.nombre}>
            <Input
              id="articulo-nombre"
              value={nombre}
              onChange={(e) => {
                limpiar("nombre");
                setNombre(e.target.value);
              }}
              placeholder="Ej. Cable duplex calibre 18"
              autoComplete="off"
              className={cn(CAMPO_CLS, CAMPO_CON_ICONO_CLS, errores.nombre && CAMPO_ERROR_CLS)}
              {...propsInvalido("nombre", errores.nombre)}
            />
          </CampoFormulario>

          <div className="grid gap-3 sm:grid-cols-2">
            <CampoFormulario etiqueta="Categoría" htmlFor="articulo-categoria">
              <Select
                value={categoria}
                onValueChange={(v) => {
                  setTocado(true);
                  setCategoria(v as CategoriaArticulo);
                }}
              >
                <SelectTrigger id="articulo-categoria" className={SELECT_CLS}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIAS_ARTICULO.map((c) => (
                    <SelectItem key={c} value={c}>
                      {CATEGORIA_ARTICULO_LABELS[c]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </CampoFormulario>

            <CampoFormulario
              etiqueta="Se mide en"
              htmlFor="articulo-unidad"
              ayuda="Cambia cómo se cuenta: piezas para arneses, metros para cable."
            >
              <Select
                value={unidad}
                onValueChange={(v) => {
                  setTocado(true);
                  setUnidad(v as UnidadArticulo);
                }}
              >
                <SelectTrigger id="articulo-unidad" className={SELECT_CLS}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {UNIDADES_ARTICULO.map((u) => (
                    <SelectItem key={u} value={u}>
                      {UNIDAD_ARTICULO_LABELS[u]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </CampoFormulario>
          </div>

          <CampoFormulario
            etiqueta="Código de barras"
            htmlFor="articulo-codigo"
            icono={Barcode}
            error={errores.codigo}
            ayuda="El de la caja. Dispara la pistola con el campo enfocado y se llena solo."
          >
            <Input
              id="articulo-codigo"
              value={codigo}
              onChange={(e) => {
                limpiar("codigo");
                setCodigo(e.target.value);
              }}
              placeholder="Opcional"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="characters"
              spellCheck={false}
              className={cn(CAMPO_CLS, CAMPO_CON_ICONO_CLS, "font-mono", errores.codigo && CAMPO_ERROR_CLS)}
              {...propsInvalido("codigo", errores.codigo)}
            />
          </CampoFormulario>

          <SeccionFormulario titulo="Control de almacén" descripcion="Todo esto es opcional.">
            <div className="grid gap-3 sm:grid-cols-3">
              <CampoFormulario etiqueta="Mínimo" htmlFor="articulo-minimo" error={errores.minimo} ayuda="Avisa al bajar de aquí.">
                <Input
                  id="articulo-minimo"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={minimo}
                  onChange={(e) => {
                    limpiar("minimo");
                    setMinimo(e.target.value);
                  }}
                  placeholder="0"
                  className={cn(CAMPO_CLS, errores.minimo && CAMPO_ERROR_CLS)}
                  {...propsInvalido("minimo", errores.minimo)}
                />
              </CampoFormulario>

              <CampoFormulario etiqueta="Ubicación" htmlFor="articulo-ubicacion" icono={MapPin}>
                <Input
                  id="articulo-ubicacion"
                  value={ubicacion}
                  onChange={(e) => setUbicacion(e.target.value)}
                  placeholder="Ej. Estante B"
                  autoComplete="off"
                  className={cn(CAMPO_CLS, CAMPO_CON_ICONO_CLS)}
                />
              </CampoFormulario>

              <CampoFormulario etiqueta="Costo unitario" htmlFor="articulo-costo">
                <Input
                  id="articulo-costo"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  value={costoUnitario}
                  onChange={(e) => setCostoUnitario(e.target.value)}
                  placeholder="Opcional"
                  className={CAMPO_CLS}
                />
              </CampoFormulario>
            </div>
          </SeccionFormulario>

          {!esEdicion && (
            <CampoFormulario
              etiqueta="Cantidad con la que empieza"
              htmlFor="articulo-existencia"
              error={errores.existenciaInicial}
              ayuda="Entra como el primer movimiento del artículo, para que el libro cuadre desde el día uno."
            >
              <Input
                id="articulo-existencia"
                type="number"
                inputMode="numeric"
                min={0}
                value={existenciaInicial}
                onChange={(e) => {
                  limpiar("existenciaInicial");
                  setExistenciaInicial(e.target.value);
                }}
                placeholder="0"
                className={cn(CAMPO_CLS, errores.existenciaInicial && CAMPO_ERROR_CLS)}
                {...propsInvalido("existenciaInicial", errores.existenciaInicial)}
              />
            </CampoFormulario>
          )}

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
              {esEdicion ? "Guardar cambios" : "Dar de alta"}
            </Button>
          </PieFormulario>
        </form>
      </DialogContent>

      <ConfirmarDescarte
        open={guarda.confirmandoDescarte}
        onOpenChange={guarda.setConfirmandoDescarte}
        onDescartar={guarda.descartar}
        que="los datos del artículo"
      />
    </Dialog>
  );
}
