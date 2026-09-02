import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Calendar, CalendarClock, Camera, Car, DollarSign, Fingerprint, Gauge, Hash, ImagePlus, Loader2, Palette, Save } from "lucide-react";
import { toast } from "sonner";

import { propsInvalido } from "@/components/common/CampoError";
import { ConfirmarDescarte } from "@/components/common/ConfirmarDescarte";
import { SelectorBuscable } from "@/components/common/SelectorBuscable";
import {
  CabeceraDialogo,
  CampoFormulario,
  CAMPO_CLS,
  PieFormulario,
  SELECT_CLS,
  SeccionFormulario,
} from "@/components/common/Formulario";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/context/AuthContext";
import { useCierreSeguro } from "@/hooks/useCierreSeguro";
import { useErroresCampo } from "@/hooks/useErroresCampo";
import { COLLECTIONS } from "@/lib/collections";
import { MARCA_OTRA, MARCAS_VEHICULO, MODELO_OTRO, MODELOS_POR_MARCA } from "@/data/vehiculosCatalogo";
import { ClientFormDialog } from "@/modules/clients/ClientFormDialog";
import { EvidenciasSection } from "@/modules/clients/EvidenciasSection";
import { GRUPOS_EVIDENCIAS_VEHICULO } from "@/modules/vehicles/evidenciasVehiculo";
import { subirEvidenciaComprimida } from "@/services/evidenciaService";
import { leerPlacaDesdeImagen } from "@/services/plateOcrService";
import { actualizarVehiculo, crearVehiculo, placaExists, type VehiculoFormData } from "@/services/vehiculoService";
import { decodeVin } from "@/services/vinService";
import { hoyISO } from "@/utils/format";
import { isValidPlaca, isValidVin, normalizePlaca } from "@/utils/validators";
import type { CompressedImage } from "@/utils/imageCompression";
import { TIPO_VEHICULO_LABELS, TIPOS_VEHICULO } from "@/types";
import type { Cliente, EstatusVehiculo, TipoVehiculo, Vehiculo } from "@/types";

const ANIO_ACTUAL = new Date().getFullYear();

/** Todos los años que la validación acepta (1980 … año próximo), del más reciente al más viejo.
 *  Es la lista del selector de Año: al cubrir el rango completo, un año inválido ya ni se puede elegir. */
const ANIOS_VEHICULO: string[] = Array.from({ length: ANIO_ACTUAL + 1 - 1980 + 1 }, (_, i) => String(ANIO_ACTUAL + 1 - i));

/** Sugerencias del campo «Color». No es una lista cerrada: el campo sigue admitiendo lo que sea. */
const COLORES_VEHICULO = [
  "Blanco",
  "Negro",
  "Gris",
  "Plata",
  "Rojo",
  "Azul",
  "Verde",
  "Beige",
  "Café",
  "Amarillo",
  "Naranja",
  "Vino",
] as const;

/** Sentinelas del selector de Color (paso 42). El campo sigue admitiendo lo que sea vía «Otro». */
const COLOR_OTRO = "Otro color (escribir)";
const SIN_COLOR = "__SIN_COLOR__";
/** Renglón fijo del buscador de cliente que abre el alta de cliente encima. */
const CLIENTE_NUEVO = "__CLIENTE_NUEVO__";

const vacio = (clienteIdPorDefecto?: string): VehiculoFormData => ({
  placas: "",
  numeroEconomico: "",
  marca: "",
  modelo: "",
  anio: ANIO_ACTUAL,
  color: "",
  numeroSerieVin: "",
  tipoVehiculo: "Particular",
  clienteId: clienteIdPorDefecto ?? "",
  estatus: "Activo",
  kilometrajeActual: undefined,
  cuotaMensual: undefined,
  fechaInicioCobroStr: "",
});

interface VehicleFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null = creando un vehículo nuevo; un Vehiculo = editándolo. */
  vehiculo: Vehiculo | null;
  clientes: Cliente[];
  onSaved?: () => void;
  /**
   * Se abrió DESDE el expediente de un cliente (paso 61): se apila por encima sin cerrarlo, y el
   * botón de cancelar dice «Regresar al expediente» — porque eso es exactamente lo que hace.
   * Pedido de Rodrigo: al editar una unidad desde el expediente, antes se perdía el lugar; cerrar
   * el formulario ahora te deja donde estabas, con el panel de la unidad todavía abierto.
   * El apilado va por z-index explícito y no por orden del DOM, que es demasiado frágil (misma
   * regla que `porEncima` en ClientDetailDialog).
   */
  porEncima?: boolean;
}

type CampoVehiculo = "placas" | "marca" | "modelo" | "anio" | "clienteId" | "numeroSerieVin";

export function VehicleFormDialog({ open, onOpenChange, vehiculo, clientes, onSaved, porEncima }: VehicleFormDialogProps) {
  const { firebaseUser } = useAuth();
  const [form, setForm] = useState<VehiculoFormData>(vacio());
  const [guardando, setGuardando] = useState(false);
  /** true en cuanto la persona toca cualquier campo. Es lo que decide si preguntar al salir. */
  const [tocado, setTocado] = useState(false);
  /** Errores campo por campo. Antes se devolvía el primero en un toast: había que reenviar una vez
   *  por cada problema para irlos descubriendo de uno en uno. */
  const { errores, mostrar, limpiar, limpiarTodos } = useErroresCampo<CampoVehiculo>();
  /** Id del vehículo recién creado en esta misma sesión del diálogo, para mostrar Evidencias sin cerrar. */
  const [vehiculoCreadoId, setVehiculoCreadoId] = useState<string | null>(null);
  const esEdicion = !!vehiculo;
  const vehiculoIdEfectivo = vehiculo?.id ?? vehiculoCreadoId;

  // Marca/Modelo se capturan con un selector (evita typos tipo "Versa"/"Bersa"); "Otra/Otro"
  // revela un campo de texto libre para lo que no esté en el catálogo (ver vehiculosCatalogo.ts).
  const [marcaSeleccion, setMarcaSeleccion] = useState("");
  const [marcaPersonalizada, setMarcaPersonalizada] = useState("");
  const [modeloSeleccion, setModeloSeleccion] = useState("");
  const [modeloPersonalizada, setModeloPersonalizada] = useState("");
  const [colorSeleccion, setColorSeleccion] = useState("");
  const [colorPersonalizado, setColorPersonalizado] = useState("");
  /** Alta de cliente apilada encima (paso 42): nombre tecleado en el buscador y el recién creado,
   *  para que el botón lo muestre al instante mientras llega el refresco de la suscripción. */
  const [clienteFormOpen, setClienteFormOpen] = useState(false);
  const [clientePrefillNombre, setClientePrefillNombre] = useState("");
  const [clienteReciente, setClienteReciente] = useState<{ id: string; nombre: string } | null>(null);
  const modelosDisponibles = marcaSeleccion && marcaSeleccion !== MARCA_OTRA ? (MODELOS_POR_MARCA[marcaSeleccion] ?? []) : [];

  // Foto de la placa: se lee con OCR al capturarla (precarga el campo "Placas") y se guarda como
  // evidencia hasta que el vehículo se guarde de verdad (crear o editar).
  const [leyendoPlaca, setLeyendoPlaca] = useState(false);
  const [placaEvidencia, setPlacaEvidencia] = useState<{ comprimida: CompressedImage } | null>(null);
  /** Tope de "Cobra desde": una fecha futura apagaba la facturación del vehículo en silencio. */
  const [topeFecha, setTopeFecha] = useState(hoyISO);
  const placaInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setTocado(false);
    setTopeFecha(hoyISO());
    limpiarTodos();

    if (vehiculo) {
      setForm({
        placas: vehiculo.placas,
        numeroEconomico: vehiculo.numeroEconomico ?? "",
        marca: vehiculo.marca,
        modelo: vehiculo.modelo,
        anio: vehiculo.anio,
        color: vehiculo.color ?? "",
        numeroSerieVin: vehiculo.numeroSerieVin ?? "",
        tipoVehiculo: vehiculo.tipoVehiculo,
        clienteId: vehiculo.clienteId,
        estatus: vehiculo.estatus,
        kilometrajeActual: vehiculo.kilometrajeActual,
        cuotaMensual: vehiculo.cuotaMensual,
        fechaInicioCobroStr: vehiculo.fechaInicioCobro ? vehiculo.fechaInicioCobro.toDate().toISOString().slice(0, 10) : "",
      });

      const marcaConocida = MARCAS_VEHICULO.includes(vehiculo.marca);
      setMarcaSeleccion(marcaConocida ? vehiculo.marca : MARCA_OTRA);
      setMarcaPersonalizada(marcaConocida ? "" : vehiculo.marca);

      const modelosDeMarca = marcaConocida ? (MODELOS_POR_MARCA[vehiculo.marca] ?? []) : [];
      const modeloConocido = modelosDeMarca.includes(vehiculo.modelo);
      setModeloSeleccion(modeloConocido ? vehiculo.modelo : MODELO_OTRO);
      setModeloPersonalizada(modeloConocido ? "" : vehiculo.modelo);

      const colorGuardado = vehiculo.color ?? "";
      const colorConocido = (COLORES_VEHICULO as readonly string[]).includes(colorGuardado);
      setColorSeleccion(colorGuardado ? (colorConocido ? colorGuardado : COLOR_OTRO) : "");
      setColorPersonalizado(colorConocido ? "" : colorGuardado);
    } else {
      setForm(vacio());
      setMarcaSeleccion("");
      setMarcaPersonalizada("");
      setModeloSeleccion("");
      setModeloPersonalizada("");
      setColorSeleccion("");
      setColorPersonalizado("");
    }
    setClienteFormOpen(false);
    setClientePrefillNombre("");
    setClienteReciente(null);

    setVehiculoCreadoId(null);
    setPlacaEvidencia(null);
  }, [open, vehiculo, limpiarTodos]);

  function update<K extends keyof VehiculoFormData>(key: K, value: VehiculoFormData[K]) {
    setTocado(true);
    limpiar(key as CampoVehiculo);
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  /** `textoBuscado` llega del buscador cuando se eligió «Otra marca» sin coincidencias: lo que la
   *  persona ya escribió (p. ej. «Tesla») pasa directo al campo libre para no teclearlo dos veces. */
  function onMarcaSeleccionChange(value: string, textoBuscado = "") {
    setMarcaSeleccion(value);
    setModeloSeleccion("");
    setModeloPersonalizada("");
    update("modelo", "");
    if (value === MARCA_OTRA) {
      const personalizada = textoBuscado || marcaPersonalizada;
      setMarcaPersonalizada(personalizada);
      update("marca", personalizada.trim());
    } else {
      update("marca", value);
    }
  }

  function onMarcaPersonalizadaChange(value: string) {
    setMarcaPersonalizada(value);
    update("marca", value.trim());
  }

  function onModeloSeleccionChange(value: string, textoBuscado = "") {
    setModeloSeleccion(value);
    if (value === MODELO_OTRO) {
      const personalizada = textoBuscado || modeloPersonalizada;
      setModeloPersonalizada(personalizada);
      update("modelo", personalizada.trim());
    } else {
      update("modelo", value);
    }
  }

  function onModeloPersonalizadaChange(value: string) {
    setModeloPersonalizada(value);
    update("modelo", value.trim());
  }

  function onColorSeleccionChange(value: string, textoBuscado = "") {
    if (value === SIN_COLOR) {
      setColorSeleccion("");
      setColorPersonalizado("");
      update("color", "");
      return;
    }
    setColorSeleccion(value);
    if (value === COLOR_OTRO) {
      const personalizado = textoBuscado || colorPersonalizado;
      setColorPersonalizado(personalizado);
      update("color", personalizado.trim());
    } else {
      update("color", value);
    }
  }

  function onColorPersonalizadoChange(value: string) {
    setColorPersonalizado(value);
    update("color", value.trim());
  }

  /** Autocompleta marca/modelo/año a partir del VIN — solo al crear, y nunca pisa datos ya capturados. */
  async function onVinBlur() {
    if (esEdicion) return;
    const vin = (form.numeroSerieVin ?? "").trim().toUpperCase();
    if (!isValidVin(vin)) return;

    try {
      const resultado = await decodeVin(vin);
      if (!resultado) return;
      let algoCompletado = false;

      if (resultado.marca && !form.marca.trim()) {
        const marcaEncontrada = MARCAS_VEHICULO.find((m) => m.toLowerCase() === resultado.marca!.toLowerCase());
        if (marcaEncontrada) {
          setMarcaSeleccion(marcaEncontrada);
          update("marca", marcaEncontrada);
          algoCompletado = true;

          if (resultado.modelo) {
            const modelos = MODELOS_POR_MARCA[marcaEncontrada] ?? [];
            const modeloEncontrado = modelos.find((m) => m.toLowerCase() === resultado.modelo!.toLowerCase());
            if (modeloEncontrado) {
              setModeloSeleccion(modeloEncontrado);
              update("modelo", modeloEncontrado);
            } else {
              setModeloSeleccion(MODELO_OTRO);
              setModeloPersonalizada(resultado.modelo);
              update("modelo", resultado.modelo);
            }
          }
        } else {
          setMarcaSeleccion(MARCA_OTRA);
          setMarcaPersonalizada(resultado.marca);
          update("marca", resultado.marca);
          algoCompletado = true;
        }
      }

      if (resultado.anio && form.anio === ANIO_ACTUAL) {
        update("anio", resultado.anio);
        algoCompletado = true;
      }

      if (algoCompletado) {
        toast.success("Se completaron algunos datos a partir del VIN — revisa que sean correctos.");
      }
    } catch (error) {
      // El VIN es solo un apoyo — si falla, se sigue capturando a mano sin interrumpir nada.
      console.warn(error);
    }
  }

  async function onPlacaFotoChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Solo se pueden subir imágenes.");
      return;
    }

    setLeyendoPlaca(true);
    try {
      const resultado = await leerPlacaDesdeImagen(file);
      setPlacaEvidencia({ comprimida: resultado.comprimida });
      if (resultado.placaSugerida) {
        update("placas", resultado.placaSugerida);
        toast.success(`Placa leída: ${resultado.placaSugerida}. Revisa que esté correcta.`);
      } else {
        toast.error("No se pudo leer la placa en la foto — escríbela manualmente. La foto se guardará de todos modos.");
      }
    } catch (error) {
      console.error(error);
      toast.error("No se pudo leer la foto de la placa. Puedes escribir las placas manualmente.");
    } finally {
      setLeyendoPlaca(false);
    }
  }

  async function guardarFotoPlacaSiHay(vehiculoId: string) {
    if (!placaEvidencia) return;
    try {
      await subirEvidenciaComprimida(COLLECTIONS.VEHICULOS, vehiculoId, placaEvidencia.comprimida, "Placa", { subidoPor: firebaseUser?.uid });
      setPlacaEvidencia(null);
    } catch (error) {
      console.error(error);
      toast.error("Se guardó el vehículo, pero no se pudo guardar la foto de la placa. Puedes subirla de nuevo abajo.");
    }
  }

  /** Devuelve TODOS los problemas de una vez, no el primero. */
  async function validar(): Promise<Partial<Record<CampoVehiculo, string>>> {
    const err: Partial<Record<CampoVehiculo, string>> = {};
    if (!form.placas.trim()) err.placas = "Las placas son obligatorias.";
    else if (!isValidPlaca(form.placas)) err.placas = "Entre 5 y 8 caracteres, sin espacios.";
    if (!form.marca.trim()) err.marca = "La marca es obligatoria.";
    if (!form.modelo.trim()) err.modelo = "El modelo es obligatorio.";
    if (!form.clienteId) err.clienteId = "Selecciona el cliente propietario.";
    if (form.anio < 1980 || form.anio > ANIO_ACTUAL + 1) err.anio = `Debe estar entre 1980 y ${ANIO_ACTUAL + 1}.`;
    if (form.numeroSerieVin && !isValidVin(form.numeroSerieVin)) {
      err.numeroSerieVin = "17 caracteres alfanuméricos, sin las letras I, O ni Q.";
    }

    // La consulta a Firestore solo se hace si lo demás ya está bien: no tiene caso cobrar una
    // lectura para un formulario que de todos modos no se va a guardar.
    if (Object.keys(err).length === 0 && (await placaExists(form.placas, vehiculo?.id))) {
      err.placas = "Ya existe otro vehículo con esas placas.";
    }
    return err;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setGuardando(true);
    try {
      const err = await validar();
      if (mostrar(err)) {
        toast.error(
          Object.keys(err).length === 1
            ? "Falta corregir un campo."
            : `Faltan ${Object.keys(err).length} campos por corregir.`,
        );
        return;
      }
      limpiarTodos();

      const datosLimpios: VehiculoFormData = {
        ...form,
        placas: normalizePlaca(form.placas),
        numeroEconomico: form.numeroEconomico?.trim() || undefined,
        color: form.color?.trim() || undefined,
        numeroSerieVin: form.numeroSerieVin?.trim().toUpperCase() || undefined,
        kilometrajeActual: form.kilometrajeActual || undefined,
      };

      if (esEdicion && vehiculo) {
        await actualizarVehiculo(vehiculo.id, datosLimpios);
        await guardarFotoPlacaSiHay(vehiculo.id);
        toast.success("Vehículo actualizado.");
        onOpenChange(false);
      } else {
        const nuevoId = await crearVehiculo(datosLimpios);
        await guardarFotoPlacaSiHay(nuevoId);
        toast.success("Vehículo creado. Ya puedes agregar más fotos si quieres.");
        // No cerramos el diálogo: se queda abierto para mostrar la sección de Evidencias.
        setVehiculoCreadoId(nuevoId);
      }
      onSaved?.();
    } catch (error) {
      console.error(error);
      toast.error("No se pudo guardar el vehículo. Revisa tu conexión a Firebase e intenta de nuevo.");
    } finally {
      setGuardando(false);
    }
  }

  const guarda = useCierreSeguro(tocado && !guardando, onOpenChange);

  return (
    <Dialog open={open} onOpenChange={guarda.alCambiarApertura}>
      <DialogContent
        /* max-w-3xl/4xl (antes 2xl): petición del paso 40 — con dos columnas a 672px los campos
           quedaban apretados; a 768/896px la misma retícula respira sin cambiar de estructura. */
        className={cn(
          "w-[96vw] max-h-[96vh] overflow-y-auto rounded-2xl border-slate-200/90 p-6 shadow-2xl dark:border-slate-800 sm:max-w-3xl sm:rounded-3xl sm:p-7 lg:max-w-4xl",
          porEncima && "z-popover",
        )}
        classNameFondo={porEncima ? "z-modal" : undefined}
        // Al abrir, el foco va al primer campo real y no al botón de cerrar: quien captura empieza escribiendo.
        onOpenAutoFocus={(evento) => {
          evento.preventDefault();
          document.getElementById("placas")?.focus();
        }}
      >
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <CabeceraDialogo
            icono={Car}
            titulo={esEdicion ? "Editar vehículo" : vehiculoCreadoId ? "Vehículo creado" : "Nuevo vehículo"}
            descripcion={
              esEdicion
                ? "Actualiza los datos del vehículo."
                : vehiculoCreadoId
                  ? "Agrega más fotos si las necesitas, y cierra cuando termines."
                  : "El GPS se asigna después de crear el vehículo, desde su fila en la tabla."
            }
          />

          <div className="grid gap-4">
            <fieldset disabled={!!vehiculoCreadoId} className="grid gap-4 sm:grid-cols-2">
              <CampoFormulario
                etiqueta="Placas"
                htmlFor="placas"
                obligatorio
                error={errores.placas}
              >
                <div className="flex gap-2">
                  <Input
                    id="placas"
                    maxLength={8}
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    value={form.placas}
                    onChange={(e) => update("placas", e.target.value.toUpperCase())}
                    placeholder="ABC1234"
                    className={cn(CAMPO_CLS, "flex-1 uppercase")}
                    {...propsInvalido("placas", errores.placas)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => placaInputRef.current?.click()}
                    disabled={leyendoPlaca}
                    title="Leer la placa desde una foto"
                  >
                    {leyendoPlaca ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                  </Button>
                </div>
                <input ref={placaInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onPlacaFotoChange} />
                <p className="text-xs text-muted-foreground">Puedes tomarle una foto a la placa para intentar leerla — siempre revisa el resultado.</p>
              </CampoFormulario>

              <CampoFormulario
                etiqueta="Número económico"
                htmlFor="numeroEconomico"
                icono={Hash}
              >
                <Input id="numeroEconomico" autoComplete="off" value={form.numeroEconomico} onChange={(e) => update("numeroEconomico", e.target.value)}  className={CAMPO_CLS} />
              </CampoFormulario>

              <CampoFormulario
                etiqueta="Marca"
                htmlFor="marca"
                obligatorio
                error={errores.marca}
              >
                <SelectorBuscable
                  id="marca"
                  valor={marcaSeleccion}
                  opciones={MARCAS_VEHICULO}
                  opcionOtra={MARCA_OTRA}
                  placeholder="Selecciona una marca"
                  textoVacio="Ninguna marca coincide."
                  onCambio={onMarcaSeleccionChange}
                  className={SELECT_CLS}
                  {...propsInvalido("marca", errores.marca)}
                />
                {marcaSeleccion === MARCA_OTRA && (
                  <Input
                    value={marcaPersonalizada}
                    onChange={(e) => onMarcaPersonalizadaChange(e.target.value)}
                    placeholder="Escribe la marca"
                    className={cn(CAMPO_CLS, "mt-1.5")}
                  />
                )}
              </CampoFormulario>

              <CampoFormulario
                etiqueta="Modelo"
                htmlFor="modelo"
                obligatorio
                error={errores.modelo}
              >
                {marcaSeleccion && marcaSeleccion !== MARCA_OTRA ? (
                  <>
                    <SelectorBuscable
                      id="modelo"
                      valor={modeloSeleccion}
                      opciones={modelosDisponibles}
                      opcionOtra={MODELO_OTRO}
                      placeholder="Selecciona un modelo"
                      textoVacio="Ningún modelo coincide."
                      onCambio={onModeloSeleccionChange}
                      className={SELECT_CLS}
                      {...propsInvalido("modelo", errores.modelo)}
                    />
                    {modeloSeleccion === MODELO_OTRO && (
                      <Input
                        value={modeloPersonalizada}
                        onChange={(e) => onModeloPersonalizadaChange(e.target.value)}
                        placeholder="Escribe el modelo"
                        className={cn(CAMPO_CLS, "mt-1.5")}
                      />
                    )}
                  </>
                ) : (
                  <Input
                    id="modelo"
                    value={modeloPersonalizada}
                    onChange={(e) => onModeloPersonalizadaChange(e.target.value)}
                    placeholder={marcaSeleccion ? "Escribe el modelo" : "Primero elige la marca"}
                    disabled={!marcaSeleccion}
                    {...propsInvalido("modelo", errores.modelo)}
                   className={CAMPO_CLS} />
                )}
              </CampoFormulario>

              <CampoFormulario
                etiqueta="Año"
                htmlFor="anio"
                icono={Calendar}
                error={errores.anio}
              >
                {/* Antes era un input numérico libre; ahora la lista cubre exactamente el rango que
                    la validación acepta (1980…próximo año), así que escribir «19» o «202» filtra al
                    instante y un año inválido ya ni se puede elegir. */}
                <SelectorBuscable
                  id="anio"
                  valor={form.anio ? String(form.anio) : ""}
                  opciones={ANIOS_VEHICULO}
                  placeholder="Selecciona el año"
                  textoVacio="Ningún año coincide (válidos: 1980 en adelante)."
                  inputMode="numeric"
                  onCambio={(v) => update("anio", Number(v))}
                  className={SELECT_CLS}
                  {...propsInvalido("anio", errores.anio)}
                />
              </CampoFormulario>

              <CampoFormulario
                etiqueta="Color"
                htmlFor="color"
                icono={Palette}
              >
                {/* Antes era un <datalist> nativo: Chrome lo pinta con su lista negra del
                    sistema, ajena a todo el lenguaje de la app (paso 42). Mismo panel que
                    marca/modelo; «Otro color» hereda lo tecleado, y «Sin especificar» limpia
                    porque el campo es opcional. */}
                <SelectorBuscable
                  id="color"
                  valor={colorSeleccion}
                  opciones={[...COLORES_VEHICULO]}
                  opcionesFijas={[{ valor: SIN_COLOR, etiqueta: "Sin especificar" }]}
                  opcionOtra={COLOR_OTRO}
                  placeholder="Ej. Blanco"
                  textoVacio="Ningún color sugerido coincide."
                  onCambio={onColorSeleccionChange}
                  className={SELECT_CLS}
                />
                {colorSeleccion === COLOR_OTRO && (
                  <Input
                    value={colorPersonalizado}
                    onChange={(e) => onColorPersonalizadoChange(e.target.value)}
                    placeholder="Escribe el color"
                    className={cn(CAMPO_CLS, "mt-1.5")}
                  />
                )}
              </CampoFormulario>

              <CampoFormulario
                etiqueta="Tipo de vehículo"
                htmlFor="tipoVehiculo"
              >
                <Select value={form.tipoVehiculo} onValueChange={(v) => update("tipoVehiculo", v as TipoVehiculo)}>
                  <SelectTrigger id="tipoVehiculo" className={SELECT_CLS}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TIPOS_VEHICULO.map((t) => (
                      <SelectItem key={t} value={t}>
                        {TIPO_VEHICULO_LABELS[t]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </CampoFormulario>

              {esEdicion && (
                <CampoFormulario
                  etiqueta="Estatus"
                  htmlFor="estatusVehiculo"
                >
                  <Select value={form.estatus} onValueChange={(v) => update("estatus", v as EstatusVehiculo)}>
                    <SelectTrigger id="estatusVehiculo" className={SELECT_CLS}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Activo">Activo</SelectItem>
                      <SelectItem value="Inactivo">Inactivo</SelectItem>
                      <SelectItem value="En Taller">En Taller</SelectItem>
                    </SelectContent>
                  </Select>
                </CampoFormulario>
              )}

              <CampoFormulario
                etiqueta="Cliente propietario"
                htmlFor="clienteId"
                obligatorio
                error={errores.clienteId}
                className="sm:col-span-2"
              >
                <SelectorBuscable
                  id="clienteId"
                  valor={form.clienteId}
                  opciones={[
                    ...clientes.map((c) => ({
                      valor: c.id,
                      etiqueta: c.nombreCompleto,
                      detalle: c.empresaRazonSocial || undefined,
                    })),
                    // El recién creado, mientras el refresco de la suscripción lo trae de verdad:
                    // sin esto el botón enseñaría el id crudo un instante.
                    ...(clienteReciente && !clientes.some((c) => c.id === clienteReciente.id)
                      ? [{ valor: clienteReciente.id, etiqueta: clienteReciente.nombre }]
                      : []),
                  ]}
                  opcionesFijas={[{ valor: CLIENTE_NUEVO, etiqueta: "＋ Crear un cliente nuevo…" }]}
                  placeholder="Selecciona un cliente"
                  textoVacio="Ningún cliente coincide."
                  onCambio={(v, textoBuscado) => {
                    if (v === CLIENTE_NUEVO) {
                      setClientePrefillNombre(textoBuscado);
                      setClienteFormOpen(true);
                      return;
                    }
                    update("clienteId", v);
                  }}
                  {...propsInvalido("clienteId", errores.clienteId)}
                />
                {clientes.length === 0 && (
                  <p className="text-xs text-warning">No hay clientes activos. Crea uno primero en el módulo de Clientes.</p>
                )}
              </CampoFormulario>

              <CampoFormulario
                etiqueta="VIN / número de serie"
                htmlFor="numeroSerieVin"
                icono={Fingerprint}
                error={errores.numeroSerieVin}
              >
                <Input
                  id="numeroSerieVin"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  value={form.numeroSerieVin}
                  onChange={(e) => update("numeroSerieVin", e.target.value.toUpperCase())}
                  onBlur={() => void onVinBlur()}
                  className={cn(CAMPO_CLS, "uppercase")}
                  maxLength={17}
                  {...propsInvalido("numeroSerieVin", errores.numeroSerieVin)}
                />
                <p className="text-xs text-muted-foreground">Si pones el VIN completo (17 caracteres), intentamos completar marca/modelo/año.</p>
              </CampoFormulario>

              <CampoFormulario
                etiqueta="Kilometraje actual"
                htmlFor="kilometrajeActual"
                icono={Gauge}
              >
                <Input
                  id="kilometrajeActual"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={form.kilometrajeActual ?? ""}
                  onChange={(e) => update("kilometrajeActual", e.target.value ? Number(e.target.value) : undefined)}
                 className={CAMPO_CLS} />
              </CampoFormulario>

              <SeccionFormulario
                titulo="Facturación del servicio"
                className="sm:col-span-2"
              >
                <p className="text-xs text-muted-foreground">
                  Opcional — solo llénalo si quieres que este vehículo aparezca en Finanzas.
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <CampoFormulario
                    etiqueta="Cuota mensual (MXN)"
                    htmlFor="cuotaMensual"
                    icono={DollarSign}
                  >
                    <Input
                      id="cuotaMensual"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="0.01"
                      value={form.cuotaMensual ?? ""}
                      onChange={(e) => update("cuotaMensual", e.target.value ? Number(e.target.value) : undefined)}
                      placeholder="Sin cuota configurada"
                     className={CAMPO_CLS} />
                  </CampoFormulario>
                  <CampoFormulario
                    etiqueta="Cobra desde"
                    htmlFor="fechaInicioCobro"
                    icono={CalendarClock}
                  >
                    <Input
                      id="fechaInicioCobro"
                      type="date"
                      value={form.fechaInicioCobroStr}
                      max={topeFecha}
                      onChange={(e) => update("fechaInicioCobroStr", e.target.value)}
                     className={CAMPO_CLS} />
                    <p className="text-xs text-muted-foreground">
                      Vacío = se usa la fecha en que se registró el vehículo. No puede ser futura: mientras no llegue
                      esa fecha, el vehículo no genera ningún adeudo.
                    </p>
                  </CampoFormulario>
                </div>
              </SeccionFormulario>
            </fieldset>

            {vehiculoIdEfectivo ? (
              <EvidenciasSection parentCollection={COLLECTIONS.VEHICULOS} parentId={vehiculoIdEfectivo} grupos={GRUPOS_EVIDENCIAS_VEHICULO} />
            ) : (
              // Las evidencias necesitan que el vehículo exista para colgarse de él, así que no se
              // pueden subir todavía. Antes simplemente no aparecía nada, y quien capturaba daba por
              // hecho que la app no permitía fotos. Ahora se anuncian.
              <div className="flex items-start gap-3 rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 p-4 dark:border-slate-700 dark:bg-slate-900/30">
                <ImagePlus className="mt-0.5 h-5 w-5 shrink-0 text-slate-400" />
                <div className="text-xs text-muted-foreground">
                  <p className="font-semibold text-foreground">Fotos de la unidad y de la instalación</p>
                  <p className="mt-0.5">
                    Al guardar, este mismo formulario se queda abierto para que el instalador suba las fotos de la
                    unidad, de las placas y de la instalación del GPS, sin tener que buscar el vehículo otra vez.
                  </p>
                </div>
              </div>
            )}
          </div>

          <PieFormulario>
            {vehiculoCreadoId ? (
              <Button type="button" onClick={() => onOpenChange(false)} className="h-10 gap-2 rounded-xl px-5 text-xs font-semibold">
                Listo
              </Button>
            ) : (
              <>
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={guardando} className="h-10 rounded-xl px-4 text-xs font-medium">
                  {porEncima ? "Regresar al expediente" : "Cancelar"}
                </Button>
                <Button type="submit" disabled={guardando} className="h-10 gap-2 rounded-xl px-5 text-xs font-semibold">
                  {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  {esEdicion ? "Guardar cambios" : "Crear vehículo"}
                </Button>
              </>
            )}
          </PieFormulario>
        </form>
      </DialogContent>

      {/* Alta de cliente SIN salir del vehículo (paso 42): se apila encima, y al guardarse el
          cliente queda elegido solo. El nombre tecleado en el buscador llega ya puesto. */}
      <ClientFormDialog
        open={clienteFormOpen}
        onOpenChange={setClienteFormOpen}
        cliente={null}
        nombreInicial={clientePrefillNombre}
        onCreado={(id) => {
          setClienteReciente({ id, nombre: clientePrefillNombre || "Cliente nuevo" });
          update("clienteId", id);
        }}
      />

      <ConfirmarDescarte
        open={guarda.confirmandoDescarte}
        onOpenChange={guarda.setConfirmandoDescarte}
        onDescartar={guarda.descartar}
        que="los datos del vehículo"
      />
    </Dialog>
  );
}
