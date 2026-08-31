import { useEffect, useRef, useState, type FormEvent, type ReactNode, type ComponentType } from "react";
import {
  Building2,
  Calendar,
  CheckCircle2,
  CreditCard,
  Fingerprint,
  IdCard,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  Mail,
  MapPin,
  Phone,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  User,
  UserPlus,
  Users,
} from "lucide-react";
import { toast } from "sonner";

import { ConfirmarDescarte } from "@/components/common/ConfirmarDescarte";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/context/AuthContext";
import { useCierreSeguro } from "@/hooks/useCierreSeguro";
import { COLLECTIONS } from "@/lib/collections";
import { cn } from "@/lib/utils";
import { comportamientoScroll } from "@/utils/movimiento";
import { actualizarCliente, avatarInmediato, buscarClientesSimilares, crearCliente, setFotoPerfilCliente, type ClienteFormData } from "@/services/clienteService";
import { subirEvidenciaComprimida } from "@/services/evidenciaService";
import type { LecturaIne } from "@/services/ineOcrService";
import { hoyISO } from "@/utils/format";
import { isValidCorreo, isValidCurp, isValidRfc, isValidTelefono } from "@/utils/validators";
import { propsInvalido } from "@/components/common/CampoError";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { EvidenciasSection, type GrupoEvidencia } from "@/modules/clients/EvidenciasSection";
import { IneScanButton } from "@/modules/clients/IneScanButton";
import type { Cliente, EstatusCliente, TipoCliente } from "@/types";

const GRUPOS_EVIDENCIAS_CLIENTE: GrupoEvidencia[] = [
  { tipo: "INE", etiqueta: "INE", icono: IdCard },
  { tipo: "Vehiculo", etiqueta: "Vehículo / otras fotos", icono: ImagePlus },
];

const TIPOS_CLIENTE: TipoCliente[] = ["Particular", "Flotillero", "Empresarial"];

const VACIO: ClienteFormData = {
  nombreCompleto: "",
  empresaRazonSocial: "",
  rfc: "",
  telefono: "",
  correo: "",
  direccion: "",
  curp: "",
  fechaNacimientoStr: "",
  tipoCliente: "Particular",
  estatus: "Activo",
};

/** Estilo de inputs elegantes con esquinas redondeadas y foco en verde Kotan */
/** Estética del módulo de Clientes. La ALTURA ya no se fija aquí: vive en `input.tsx` y
 *  `select.tsx`, que es donde debía estar — era el único módulo con una altura distinta. */
const CAMPO_CLS =
  "rounded-xl text-[13.5px] shadow-none border-slate-200 dark:border-slate-800 transition-all duration-200 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:border-primary";
const CAMPO_ERROR_CLS = "border-destructive focus-visible:ring-destructive focus-visible:border-destructive";

type Errores = Partial<Record<keyof ClienteFormData, string>>;

/** Cómo se llama cada campo en el aviso, para poder nombrarlo en vez de decir «el marcado en rojo». */
const ETIQUETAS_CAMPO: Partial<Record<keyof ClienteFormData, string>> = {
  nombreCompleto: "el nombre completo",
  telefono: "el teléfono",
  correo: "el correo",
  rfc: "el RFC",
  curp: "la CURP",
};

interface ClientFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null = creando un cliente nuevo; un Cliente = editándolo. */
  cliente: Cliente | null;
  onSaved?: () => void;
}

export function ClientFormDialog({ open, onOpenChange, cliente, onSaved }: ClientFormDialogProps) {
  const { firebaseUser } = useAuth();
  const [form, setForm] = useState<ClienteFormData>(VACIO);
  const [errores, setErrores] = useState<Errores>({});
  const [guardando, setGuardando] = useState(false);
  /** true en cuanto la persona toca cualquier campo. Es lo que decide si preguntar al salir. */
  const [tocado, setTocado] = useState(false);
  /** Id del cliente recién creado en esta misma sesión del diálogo (aún sin cerrar), para poder
   *  mostrar la sección de Evidencias inmediatamente después de crear, sin cerrar y reabrir. */
  const [clienteCreadoId, setClienteCreadoId] = useState<string | null>(null);
  /** Vista previa optimista del avatar — se llena al escanear una INE, antes de que la
   *  suscripción a Firestore refleje el nuevo fotoPerfilDataUrl. */
  const [fotoPerfilPreview, setFotoPerfilPreview] = useState<string | null>(null);
  const [confirmarQuitarFoto, setConfirmarQuitarFoto] = useState(false);
  /** Cuando se escanea una INE ANTES de crear el cliente (sin id todavía), la lectura se guarda
   *  aquí y se persiste justo después de crearCliente — ver handleSubmit. */
  const [ineParaGuardarAlCrear, setIneParaGuardarAlCrear] = useState<LecturaIne | null>(null);
  /** Mismo patrón que ineParaGuardarAlCrear, pero para una foto subida a mano (ver
   *  manejarFotoManual) — camino alterno para cuando no se puede leer la INE. */
  const [fotoManualParaGuardarAlCrear, setFotoManualParaGuardarAlCrear] = useState<string | null>(null);
  const [subiendoFoto, setSubiendoFoto] = useState(false);
  /** Tope de las fechas que no admiten futuro. Se refresca al abrir el diálogo para que una pestaña
   *  que pasó la medianoche no bloquee la fecha de hoy. */
  const [topeFecha, setTopeFecha] = useState(hoyISO);
  /** Posible alta duplicada detectada antes de crear: los datos ya limpios en espera y a quién se
   *  parecen. Ver buscarClientesSimilares() — avisa, no bloquea. */
  const [posibleDuplicado, setPosibleDuplicado] = useState<{ datos: ClienteFormData; parecidos: Cliente[] } | null>(null);
  const fileInputManualRef = useRef<HTMLInputElement>(null);
  /** Controla el aviso visual "se completó con tu INE". */
  const [ineJustDetected, setIneJustDetected] = useState(false);
  const esEdicion = !!cliente;
  const clienteIdEfectivo = cliente?.id ?? clienteCreadoId;

  useEffect(() => {
    if (open) {
      setTocado(false);
      setTopeFecha(hoyISO());
      setPosibleDuplicado(null);
      setClienteCreadoId(null);
      setIneParaGuardarAlCrear(null);
      setFotoManualParaGuardarAlCrear(null);
      setIneJustDetected(false);
      setErrores({});
      // La vista previa se pinta a 64 px: la miniatura basta y no cuesta ninguna lectura extra.
      setFotoPerfilPreview((cliente ? avatarInmediato(cliente) : undefined) ?? null);
      setForm(
        cliente
          ? {
              nombreCompleto: cliente.nombreCompleto,
              empresaRazonSocial: cliente.empresaRazonSocial ?? "",
              rfc: cliente.rfc ?? "",
              telefono: cliente.telefono,
              correo: cliente.correo ?? "",
              direccion: cliente.direccion ?? "",
              curp: cliente.curp ?? "",
              fechaNacimientoStr: cliente.fechaNacimiento ? cliente.fechaNacimiento.toDate().toISOString().slice(0, 10) : "",
              tipoCliente: cliente.tipoCliente,
              estatus: cliente.estatus,
            }
          : VACIO,
      );
    }
  }, [open, cliente]);

  function update<K extends keyof ClienteFormData>(key: K, value: ClienteFormData[K]) {
    setTocado(true);
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrores((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
  }

  function limpiarFormulario() {
    setForm(VACIO);
    setErrores({});
    setFotoPerfilPreview(null);
    setIneParaGuardarAlCrear(null);
    setFotoManualParaGuardarAlCrear(null);
    setIneJustDetected(false);
    toast.info("Formulario restablecido.");
  }

  function validar(): Errores {
    const err: Errores = {};
    if (!form.nombreCompleto.trim()) err.nombreCompleto = "Escribe el nombre completo.";
    if (!form.telefono.trim()) err.telefono = "Escribe un teléfono.";
    else if (!isValidTelefono(form.telefono)) err.telefono = "Debe tener 10 dígitos.";
    if (form.correo && !isValidCorreo(form.correo)) err.correo = "Ese correo no parece válido.";
    // ANTES decían «Debe tener 12-13 caracteres» y «Debe tener 18 caracteres», pero el validador
    // exige una ESTRUCTURA, no una longitud: un RFC de exactamente 13 caracteres mal formado se
    // rechazaba con un mensaje que culpaba a la longitud, que sí cumplía. La persona contaba
    // caracteres, no encontraba el error, y acababa borrando el RFC para poder guardar.
    if (form.rfc && !isValidRfc(form.rfc)) {
      err.rfc = "Formato: 3 o 4 letras, 6 dígitos de fecha (AAMMDD) y 3 caracteres. Ej. XAXX010101000.";
    }
    if (form.curp && !isValidCurp(form.curp)) {
      err.curp = "Formato: 4 letras, 6 dígitos de fecha, H o M, 5 letras y 2 caracteres. Ej. XAXX010101HDFXXX01.";
    }
    return err;
  }

  /**
   * Se llama cuando IneScanButton termina de leer una foto de INE. Rellena los campos que
   * el usuario dejó vacíos y guarda la foto completa como evidencia y el recorte de rostro como avatar.
   */
  async function manejarIneDetectada(lectura: LecturaIne) {
    setForm((prev) => ({
      ...prev,
      nombreCompleto: prev.nombreCompleto.trim() ? prev.nombreCompleto : (lectura.campos.nombreCompleto ?? prev.nombreCompleto),
      direccion: prev.direccion?.trim() ? prev.direccion : (lectura.campos.direccion ?? prev.direccion),
      curp: prev.curp?.trim() ? prev.curp : (lectura.campos.curp ?? prev.curp),
      fechaNacimientoStr: prev.fechaNacimientoStr?.trim() ? prev.fechaNacimientoStr : (lectura.campos.fechaNacimiento ?? prev.fechaNacimientoStr),
    }));
    setErrores({});
    setIneJustDetected(true);

    if (lectura.fotoRostro) {
      setFotoPerfilPreview(lectura.fotoRostro.dataUrl);
      setFotoManualParaGuardarAlCrear(null);
    }

    if (clienteIdEfectivo) {
      try {
        await subirEvidenciaComprimida(COLLECTIONS.CLIENTES, clienteIdEfectivo, lectura.comprimida, "INE", { subidoPor: firebaseUser?.uid });
        if (lectura.fotoRostro) await setFotoPerfilCliente(clienteIdEfectivo, lectura.fotoRostro.dataUrl);
        toast.success("INE escaneada: se completaron los campos vacíos y se guardó como evidencia.");
      } catch (error) {
        console.error(error);
        toast.error("Se completaron los campos, pero no se pudo guardar la foto de la INE. Puedes subirla de nuevo abajo en Evidencias.");
      }
    } else {
      setIneParaGuardarAlCrear(lectura);
      toast.success("INE escaneada: se completaron los campos vacíos. La foto se guardará al crear el cliente.");
    }
  }

  function recortarFotoCuadrada(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        const lado = Math.min(img.naturalWidth, img.naturalHeight);
        const sx = (img.naturalWidth - lado) / 2;
        const sy = (img.naturalHeight - lado) / 2;
        const SALIDA = 320;
        const canvas = document.createElement("canvas");
        canvas.width = SALIDA;
        canvas.height = SALIDA;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Este navegador no puede procesar imágenes (falta soporte de canvas)."));
          return;
        }
        ctx.drawImage(img, sx, sy, lado, lado, 0, 0, SALIDA, SALIDA);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("No se pudo leer la imagen."));
      };
      img.src = url;
    });
  }

  async function manejarFotoManual(file: File) {
    if (!file.type.startsWith("image/")) {
      toast.error("Solo se pueden subir imágenes.");
      return;
    }
    setSubiendoFoto(true);
    try {
      const dataUrl = await recortarFotoCuadrada(file);
      setFotoPerfilPreview(dataUrl);
      setIneParaGuardarAlCrear(null);

      if (clienteIdEfectivo) {
        await setFotoPerfilCliente(clienteIdEfectivo, dataUrl);
        toast.success("Foto de perfil actualizada.");
      } else {
        setFotoManualParaGuardarAlCrear(dataUrl);
        toast.success("Foto lista — se guardará al crear el cliente.");
      }
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : "No se pudo procesar la foto.");
    } finally {
      setSubiendoFoto(false);
    }
  }

  /**
   * Quitar la foto de perfil. Reemplazarla siempre se pudo —volver a escanear la INE o subir otra—
   * pero quitarla no había forma, y una foto equivocada o subida por error se quedaba para siempre.
   * El servicio ya sabía hacerlo (`setFotoPerfilCliente(id, null)` borra los campos del documento
   * y el original de la subcolección); lo que faltaba era el botón.
   */
  async function quitarFoto() {
    setConfirmarQuitarFoto(false);
    setSubiendoFoto(true);
    try {
      if (clienteIdEfectivo) await setFotoPerfilCliente(clienteIdEfectivo, null);
      setFotoPerfilPreview(null);
      setFotoManualParaGuardarAlCrear(null);
      setIneParaGuardarAlCrear(null);
      toast.success("Foto de perfil quitada.");
    } catch (error) {
      console.error(error);
      toast.error("No se pudo quitar la foto. Intenta de nuevo.");
    } finally {
      setSubiendoFoto(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const erroresEncontrados = validar();
    const camposConError = Object.keys(erroresEncontrados);
    if (camposConError.length > 0) {
      setErrores(erroresEncontrados);
      // Se nombra el campo en vez de decir «los marcados en rojo»: eso obliga a distinguir por
      // color y, para quien usa lector de pantalla, no lleva a ningún lado.
      toast.error(
        camposConError.length === 1
          ? `Falta corregir: ${ETIQUETAS_CAMPO[camposConError[0] as keyof Errores] ?? camposConError[0]}.`
          : `Faltan ${camposConError.length} campos por corregir.`,
      );
      requestAnimationFrame(() => {
        const elemento = document.getElementById(camposConError[0]);
        elemento?.scrollIntoView({ block: "center", behavior: comportamientoScroll() });
        elemento?.focus({ preventScroll: true });
      });
      return;
    }
    setErrores({});

    setGuardando(true);
    try {
      const datosLimpios: ClienteFormData = {
        ...form,
        rfc: form.rfc?.trim().toUpperCase() || undefined,
        correo: form.correo?.trim() || undefined,
        empresaRazonSocial: form.empresaRazonSocial?.trim() || undefined,
        direccion: form.direccion?.trim() || undefined,
        curp: form.curp?.trim().toUpperCase() || undefined,
        telefono: form.telefono.replace(/[\s-]/g, ""),
      };

      if (esEdicion && cliente) {
        const direccionCambio = (cliente.direccion ?? "") !== (datosLimpios.direccion ?? "");
        await actualizarCliente(cliente.id, datosLimpios, direccionCambio);
        toast.success("Cliente actualizado.");
        onOpenChange(false);
      } else {
        // Antes de crear, ver si ya existe alguien con ese teléfono o esa CURP. No bloquea: se le
        // pone enfrente a quien captura y decide. Hay validación de duplicados para placas y para
        // IMEI, pero para clientes no había ninguna.
        const parecidos = await buscarClientesSimilares({ telefono: datosLimpios.telefono, curp: datosLimpios.curp });
        if (parecidos.length > 0) {
          setPosibleDuplicado({ datos: datosLimpios, parecidos });
          return;
        }
        await crearYAdjuntar(datosLimpios);
      }
      onSaved?.();
    } catch (error) {
      console.error(error);
      toast.error("No se pudo guardar el cliente. Revisa tu conexión a Firebase e intenta de nuevo.");
    } finally {
      setGuardando(false);
    }
  }

  /** Crea el cliente y le adjunta lo que se haya preparado antes de tener id (INE o foto manual). */
  async function crearYAdjuntar(datosLimpios: ClienteFormData) {
    const nuevoId = await crearCliente(datosLimpios);
    toast.success("Cliente creado. Ya puedes agregar evidencias.");
    setClienteCreadoId(nuevoId);

    if (ineParaGuardarAlCrear) {
      try {
        await subirEvidenciaComprimida(COLLECTIONS.CLIENTES, nuevoId, ineParaGuardarAlCrear.comprimida, "INE", {
          subidoPor: firebaseUser?.uid,
        });
        if (ineParaGuardarAlCrear.fotoRostro) await setFotoPerfilCliente(nuevoId, ineParaGuardarAlCrear.fotoRostro.dataUrl);
      } catch (error) {
        console.error(error);
        toast.error("El cliente se creó, pero no se pudo guardar la INE escaneada automáticamente. Puedes subirla en Evidencias.");
      } finally {
        setIneParaGuardarAlCrear(null);
      }
    } else if (fotoManualParaGuardarAlCrear) {
      try {
        await setFotoPerfilCliente(nuevoId, fotoManualParaGuardarAlCrear);
      } catch (error) {
        console.error(error);
        toast.error("El cliente se creó, pero no se pudo guardar la foto de perfil.");
      } finally {
        setFotoManualParaGuardarAlCrear(null);
      }
    }
  }

  /** "Crear de todas formas" desde el aviso de posible duplicado. */
  async function confirmarAltaDuplicada() {
    if (!posibleDuplicado) return;
    const { datos } = posibleDuplicado;
    setPosibleDuplicado(null);
    setGuardando(true);
    try {
      await crearYAdjuntar(datos);
      onSaved?.();
    } catch (error) {
      console.error(error);
      toast.error("No se pudo guardar el cliente. Revisa tu conexión a Firebase e intenta de nuevo.");
    } finally {
      setGuardando(false);
    }
  }

  const guarda = useCierreSeguro(tocado && !guardando, onOpenChange);

  return (
    <>
    <Dialog open={open} onOpenChange={guarda.alCambiarApertura}>
      <DialogContent className="sm:max-w-5xl w-[96vw] max-h-[96vh] overflow-y-auto p-6 sm:p-7 rounded-2xl sm:rounded-3xl border-slate-200/90 dark:border-slate-800 shadow-2xl"
        // El primer elemento enfocable del diálogo es «Escanear INE», así que Radix le ponía el foco
        // al abrir y un ENTER reflejo disparaba el selector de cámara en vez de escribir el nombre.
        onOpenAutoFocus={(evento) => {
          evento.preventDefault();
          document.getElementById("nombreCompleto")?.focus();
        }}
      >
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {/* Encabezado amplio con estética moderna y paleta oficial verde Kotan */}
          <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shadow-xs">
                <UserPlus className="h-5.5 w-5.5" />
              </div>
              <DialogHeader className="space-y-0.5 text-left">
                <DialogTitle className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  {esEdicion ? "Editar cliente" : clienteCreadoId ? "Cliente creado" : "Nuevo cliente"}
                </DialogTitle>
                <DialogDescription className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  {esEdicion
                    ? "Actualiza los datos del cliente."
                    : clienteCreadoId
                      ? "Agrega la INE u otras fotos si las necesitas, y cierra cuando termines."
                      : "Captura los datos del cliente para darlo de alta."}
                </DialogDescription>
              </DialogHeader>
            </div>

            <div className="flex items-center gap-2">
              {!clienteCreadoId && (
                <IneScanButton onDetectado={manejarIneDetectada} disabled={guardando} />
              )}
            </div>
          </div>

          {/* Banner de retroalimentación tras escanear INE */}
          {ineJustDetected && (
            <div className="flex items-center gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 px-3.5 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300 animate-in fade-in slide-in-from-top-1 duration-200 ease-out">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>INE escaneada: se completaron los campos vacíos. Revisa los datos antes de guardar.</span>
            </div>
          )}

          <fieldset disabled={!!clienteCreadoId} className="space-y-4">
            {/* FILA 1: Nombre completo (Ancho completo como en la imagen de referencia) */}
            <div className="w-full">
              <FieldInput
                label="Nombre completo *"
                htmlFor="nombreCompleto"
                icon={User}
                error={errores.nombreCompleto}
              >
                <Input
                  id="nombreCompleto"
                  value={form.nombreCompleto}
                  onChange={(e) => update("nombreCompleto", e.target.value)}
                  placeholder="Nombre y apellidos"
                  className={cn(
                    "pl-10 font-medium",
                    CAMPO_CLS,
                    errores.nombreCompleto && CAMPO_ERROR_CLS,
                  )}
                  {...propsInvalido("nombreCompleto", errores.nombreCompleto)}
                />
              </FieldInput>
            </div>

            {/* FILA 2: Cuadrícula de 4 columnas (Tipo de cliente, RFC, CURP, Fecha de nacimiento) */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <FieldInput
                label="Tipo de cliente"
                htmlFor="tipoCliente"
                icon={Users}
              >
                <Select value={form.tipoCliente} onValueChange={(v) => update("tipoCliente", v as TipoCliente)}>
                  <SelectTrigger id="tipoCliente" className={cn("pl-10 font-medium", CAMPO_CLS)}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TIPOS_CLIENTE.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FieldInput>

              <FieldInput
                label="RFC"
                htmlFor="rfc"
                icon={CreditCard}
                error={errores.rfc}
              >
                <Input
                  id="rfc"
                  value={form.rfc}
                  onChange={(e) => update("rfc", e.target.value.toUpperCase())}
                  placeholder="XAXX010101000"
                  className={cn("pl-10 uppercase font-medium tracking-wide", CAMPO_CLS, errores.rfc && CAMPO_ERROR_CLS)}
                  {...propsInvalido("rfc", errores.rfc)}
                />
              </FieldInput>

              <FieldInput
                label="CURP"
                htmlFor="curp"
                icon={Fingerprint}
                error={errores.curp}
              >
                <Input
                  id="curp"
                  value={form.curp}
                  onChange={(e) => update("curp", e.target.value.toUpperCase())}
                  placeholder="XXXX000000XXXXXX00"
                  className={cn("pl-10 uppercase font-medium tracking-wide", CAMPO_CLS, errores.curp && CAMPO_ERROR_CLS)}
                  {...propsInvalido("curp", errores.curp)}
                />
              </FieldInput>

              <FieldInput
                label="Fecha de nacimiento"
                htmlFor="fechaNacimiento"
                icon={Calendar}
              >
                <Input
                  id="fechaNacimiento"
                  type="date"
                  value={form.fechaNacimientoStr}
                  max={topeFecha}
                  onChange={(e) => update("fechaNacimientoStr", e.target.value)}
                  className={cn("pl-10 font-medium", CAMPO_CLS)}
                />
              </FieldInput>
            </div>

            {/* FILA 3: Dirección (~65% ancha) y Correo (~35%) como en la imagen de referencia */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-8">
                <FieldInput
                  label="Dirección"
                  htmlFor="direccion"
                  icon={MapPin}
                >
                  <Input
                    id="direccion"
                    value={form.direccion}
                    onChange={(e) => update("direccion", e.target.value)}
                    placeholder="Calle, número exterior / interior, colonia, ciudad"
                    className={cn("pl-10 font-medium", CAMPO_CLS)}
                  />
                </FieldInput>
              </div>

              <div className="sm:col-span-4">
                <FieldInput
                  label="Correo"
                  htmlFor="correo"
                  icon={Mail}
                  error={errores.correo}
                >
                  <Input
                    id="correo"
                    type="email"
                    value={form.correo}
                    onChange={(e) => update("correo", e.target.value)}
                    placeholder="cliente@correo.com"
                    className={cn("pl-10 font-medium", CAMPO_CLS, errores.correo && CAMPO_ERROR_CLS)}
                    {...propsInvalido("correo", errores.correo)}
                  />
                </FieldInput>
              </div>
            </div>

            {/* FILA 4: Teléfono y campos dinámicos (Empresa si es flotilla/empresa, Estatus si es edición) */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div
                className={
                  form.tipoCliente !== "Particular" && esEdicion
                    ? "sm:col-span-4"
                    : form.tipoCliente !== "Particular" || esEdicion
                      ? "sm:col-span-6"
                      : "sm:col-span-12"
                }
              >
                <FieldInput
                  label="Teléfono *"
                  htmlFor="telefono"
                  icon={Phone}
                  error={errores.telefono}
                >
                  <Input
                    id="telefono"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={form.telefono}
                    onChange={(e) => update("telefono", e.target.value)}
                    placeholder="9631234567"
                    className={cn("pl-10 font-medium", CAMPO_CLS, errores.telefono && CAMPO_ERROR_CLS)}
                    {...propsInvalido("telefono", errores.telefono)}
                  />
                </FieldInput>
              </div>

              {form.tipoCliente !== "Particular" && (
                <div className={esEdicion ? "sm:col-span-5" : "sm:col-span-6"}>
                  <FieldInput
                    label="Empresa / razón social"
                    htmlFor="empresaRazonSocial"
                    icon={Building2}
                    error={errores.empresaRazonSocial}
                  >
                    <Input
                      id="empresaRazonSocial"
                      value={form.empresaRazonSocial}
                      onChange={(e) => update("empresaRazonSocial", e.target.value)}
                      placeholder="Razón social"
                      className={cn("pl-10 font-medium", CAMPO_CLS)}
                    />
                  </FieldInput>
                </div>
              )}

              {esEdicion && (
                <div className={form.tipoCliente !== "Particular" ? "sm:col-span-3" : "sm:col-span-6"}>
                  <FieldInput label="Estatus" htmlFor="estatus" icon={ShieldCheck}>
                    <Select value={form.estatus} onValueChange={(v) => update("estatus", v as EstatusCliente)}>
                      <SelectTrigger id="estatus" className={cn("pl-10 font-medium", CAMPO_CLS)}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Activo">Activo</SelectItem>
                        <SelectItem value="Inactivo">Inactivo</SelectItem>
                      </SelectContent>
                    </Select>
                  </FieldInput>
                </div>
              )}
            </div>

            {/* FILA 5: Foto del cliente (Exactamente como "Evidencia / Fotografía" en la captura) */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold tracking-wider text-slate-500 dark:text-slate-400 uppercase block">
                Foto del cliente
              </label>
              <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 p-4 sm:p-4.5 flex flex-col sm:flex-row items-start sm:items-center gap-4">
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 shadow-xs flex items-center justify-center">
                  {fotoPerfilPreview ? (
                    <img src={fotoPerfilPreview} alt="Foto del cliente" className="h-full w-full object-cover" />
                  ) : (
                    <ImageIcon className="h-7 w-7 text-slate-400" />
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={subiendoFoto}
                      onClick={() => fileInputManualRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {subiendoFoto ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
                      <span>{subiendoFoto ? "Subiendo…" : fotoPerfilPreview ? "Cambiar foto" : "Elegir foto"}</span>
                    </button>
                    {fotoPerfilPreview && !subiendoFoto && (
                      <button
                        type="button"
                        onClick={() => setConfirmarQuitarFoto(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:border-destructive hover:text-destructive dark:border-slate-700 dark:text-slate-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Quitar</span>
                      </button>
                    )}
                    <span className="text-xs text-slate-600 dark:text-slate-400 truncate font-medium">
                      {subiendoFoto
                        ? "Procesando…"
                        : fotoPerfilPreview
                          ? "Ya se guardó una foto de perfil."
                          : "No se eligió ninguna foto."}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500">
                    Formatos: JPG, PNG. Se comprimirá al 75% antes de subirse para ahorrar almacenamiento.
                  </p>
                </div>

                <input
                  ref={fileInputManualRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void manejarFotoManual(file);
                  }}
                />
              </div>
            </div>
          </fieldset>

          {/* Si el cliente fue creado, aviso de confirmación y sección de evidencias */}
          {clienteCreadoId && (
            <div className="animate-in fade-in slide-in-from-bottom-1 duration-200 flex items-center gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 ease-out">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>Cliente creado correctamente. Ya puedes agregar evidencias o cerrar cuando termines.</span>
            </div>
          )}

          {clienteIdEfectivo && (
            <div className="animate-in fade-in slide-in-from-bottom-1 duration-200 pt-3 border-t border-slate-200/80 dark:border-slate-800 ease-out">
              <EvidenciasSection parentCollection={COLLECTIONS.CLIENTES} parentId={clienteIdEfectivo} grupos={GRUPOS_EVIDENCIAS_CLIENTE} />
            </div>
          )}

          {/* FILA 6: Acciones Inferiores (Limpiar formulario a la izquierda, Cancelar y Guardar a la derecha como en la captura) */}
          <div className="flex items-center justify-between gap-3 pt-3.5 border-t border-slate-100 dark:border-slate-800/80">
            {!clienteCreadoId ? (
              <>
                <button
                  type="button"
                  onClick={limpiarFormulario}
                  disabled={guardando}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 h-10 text-xs font-medium text-slate-700 dark:text-slate-200 shadow-xs hover:bg-slate-50 dark:hover:bg-slate-800 transition-all active:scale-[0.98] cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="h-4 w-4 text-slate-400" />
                  <span>Limpiar formulario</span>
                </button>

                <div className="flex items-center justify-end gap-2.5">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => onOpenChange(false)}
                    disabled={guardando}
                    className="rounded-xl h-10 px-4 text-xs font-medium"
                  >
                    Cancelar
                  </Button>
                  <button
                    type="submit"
                    disabled={guardando}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] px-6 h-10 text-xs font-semibold text-white shadow-md shadow-emerald-600/20 transition-all disabled:opacity-50 cursor-pointer"
                  >
                    {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                    <span>{esEdicion ? "Guardar cambios" : "Crear cliente"}</span>
                  </button>
                </div>
              </>
            ) : (
              <div className="w-full flex justify-end">
                <button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] px-6 h-10 text-xs font-semibold text-white shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Listo</span>
                </button>
              </div>
            )}
          </div>
        </form>
      </DialogContent>

      <ConfirmarDescarte
        open={guarda.confirmandoDescarte}
        onOpenChange={guarda.setConfirmandoDescarte}
        onDescartar={guarda.descartar}
        que="el alta del cliente"
      />
    </Dialog>

      <ConfirmDialog
        open={confirmarQuitarFoto}
        onOpenChange={setConfirmarQuitarFoto}
        peligro
        titulo="Quitar la foto de perfil"
        descripcion="El cliente se quedará con el avatar genérico en las listas y en su expediente."
        aviso="La imagen vive únicamente aquí: no hay papelera. Si era el recorte de la INE, habrá que volver a escanearla."
        textoConfirmar="Sí, quitarla"
        textoCancelar="Cancelar"
        cargando={subiendoFoto}
        onConfirmar={() => void quitarFoto()}
      />

      <ConfirmDialog
        open={!!posibleDuplicado}
        onOpenChange={(abierto) => !abierto && setPosibleDuplicado(null)}
        titulo="¿Ya existe este cliente?"
        descripcion={
          <>
            Encontramos {posibleDuplicado?.parecidos.length === 1 ? "un registro" : `${posibleDuplicado?.parecidos.length} registros`}{" "}
            con el mismo teléfono o la misma CURP:
            <span className="mt-2 block space-y-1">
              {posibleDuplicado?.parecidos.map((c) => (
                <span key={c.id} className="block rounded-md border bg-muted/30 px-2.5 py-1.5 text-xs">
                  <span className="font-semibold text-foreground">{c.nombreCompleto}</span>
                  <span className="text-muted-foreground"> · {c.telefono}</span>
                  {c.curp && <span className="font-mono text-muted-foreground"> · {c.curp}</span>}
                </span>
              ))}
            </span>
          </>
        }
        aviso="Puede ser la misma persona capturada dos veces, o puede que compartan el teléfono de la casa o del negocio. Si es alguien distinto, adelante."
        textoConfirmar="Crear de todas formas"
        textoCancelar="Mejor reviso"
        cargando={guardando}
        onConfirmar={confirmarAltaDuplicada}
      />
    </>
  );
}

/** Wrapper para campos con icono a la izquierda y etiqueta superior */
function FieldInput({
  label,
  htmlFor,
  icon: Icon,
  error,
  children,
  className,
}: {
  label: string;
  htmlFor: string;
  icon?: ComponentType<{ className?: string }>;
  error?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={htmlFor} className="text-[11px] font-bold tracking-wider text-slate-500 dark:text-slate-400 uppercase block">
        {label}
      </label>
      <div className="relative">
        {Icon && <Icon className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none z-10" />}
        {children}
      </div>
      {/* El id lo consume `aria-describedby` del control (ver propsInvalido). Antes era un párrafo
          suelto: para un lector de pantalla el campo estaba "bien" y el mensaje era texto huérfano. */}
      {error && (
        <p
          id={`${htmlFor}-error`}
          role="alert"
          className="text-[11px] font-medium text-destructive animate-in fade-in slide-in-from-top-1 ease-out"
        >
          {error}
        </p>
      )}
    </div>
  );
}





