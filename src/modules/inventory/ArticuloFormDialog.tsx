import { useEffect, useState } from "react";
import { Barcode, Loader2, MapPin, Package, Save, Tag } from "lucide-react";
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
  }, [open, articulo, codigoInicial, limpiarTodos]);

  const guarda = useCierreSeguro(tocado && !guardando, onOpenChange);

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
