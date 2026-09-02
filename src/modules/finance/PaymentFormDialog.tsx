import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Calendar, CheckCircle2, DollarSign, ExternalLink, Loader2, Plus, Receipt, Save, Wallet, X } from "lucide-react";
import { toast } from "sonner";

import { CampoError, propsInvalido } from "@/components/common/CampoError";
import { SelectorBuscable } from "@/components/common/SelectorBuscable";
import { ConfirmarDescarte } from "@/components/common/ConfirmarDescarte";
import {
  CabeceraDialogo,
  CampoFormulario,
  CAMPO_CLS,
  PieFormulario,
  SELECT_CLS,
} from "@/components/common/Formulario";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/AuthContext";
import { useCierreSeguro } from "@/hooks/useCierreSeguro";
import { COLLECTIONS } from "@/lib/collections";
import { EvidenciasSection, type GrupoEvidencia } from "@/modules/clients/EvidenciasSection";
import { useErroresCampo } from "@/hooks/useErroresCampo";
import { actualizarPago, leerSetsDePagosDesdeServidor, registrarPago, type PagoFormData } from "@/services/pagoService";
import { CONCEPTO_PAGO_LABELS, CONCEPTOS_PAGO, METODO_PAGO_LABELS, METODOS_PAGO, type Cliente, type ConceptoPago, type MetodoPago, type Pago, type Vehiculo } from "@/types";
import { estadoCuentaVehiculo, etiquetaPeriodo, periodoDeFecha } from "@/utils/facturacion";
import { formatMoneda, hoyISO, mesHoyISO } from "@/utils/format";

const vacio = (clienteIdInicial?: string): PagoFormData => ({
  clienteId: clienteIdInicial ?? "",
  vehiculoIds: [],
  concepto: "Mensualidad",
  periodos: [periodoDeFecha(new Date())],
  monto: 0,
  metodoPago: "Efectivo",
  // hoyISO() y no toISOString(): este último trabaja en UTC y en Comitán (UTC-6) devuelve la
  // fecha de MAÑANA a partir de las 6 de la tarde.
  fechaPagoStr: hoyISO(),
  referencia: "",
  notas: "",
});

/** Los campos del pago que se pueden marcar en rojo. */
type CampoPago = "clienteId" | "vehiculoIds" | "periodos" | "monto" | "fechaPago";

/** Cómo se llama cada campo en el aviso, para poder nombrarlo en vez de decir «el marcado en rojo». */
const ETIQUETAS_CAMPO: Record<CampoPago, string> = {
  clienteId: "el cliente",
  vehiculoIds: "los vehículos",
  periodos: "los meses que cubre",
  monto: "el monto",
  fechaPago: "la fecha de pago",
};

/** La foto de la transferencia o el voucher, pegada al pago (paso 46). */
const GRUPOS_EVIDENCIAS_PAGO: GrupoEvidencia[] = [
  { tipo: "Comprobante", etiqueta: "Comprobante del pago", icono: Receipt },
];

interface PaymentFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null = registrando un pago nuevo; un Pago = editándolo. */
  pago: Pago | null;
  clientes: Cliente[];
  vehiculos: Vehiculo[];
  /** "YYYY-MM" de hoy, calculado por FinancePage (ver nota de pureza en facturacion.ts). null mientras carga. */
  periodoHoy: string | null;
  /** Si se abre desde la fila de un cliente en "Estado de cuenta", precarga ese cliente. */
  clienteIdInicial?: string;
  onSaved?: () => void;
}

export function PaymentFormDialog({ open, onOpenChange, pago, clientes, vehiculos, periodoHoy, clienteIdInicial, onSaved }: PaymentFormDialogProps) {
  const { firebaseUser } = useAuth();
  const [form, setForm] = useState<PagoFormData>(vacio());
  const [montoTocado, setMontoTocado] = useState(false);
  const [guardando, setGuardando] = useState(false);
  /** true en cuanto la persona toca cualquier campo. Es lo que decide si preguntar al salir. */
  const [tocado, setTocado] = useState(false);
  /** Topes de fecha y de mes. Ninguno de los dos admitía futuro antes: se podía registrar un pago
   *  con fecha de 2099 y cobrar el período 2099-12. */
  const [topeFecha, setTopeFecha] = useState(hoyISO);
  const [topeMes, setTopeMes] = useState(mesHoyISO);
  const esEdicion = !!pago;
  /** Pago recién registrado en esta sesión del diálogo: se queda abierto para adjuntar el
   *  comprobante y mandar la confirmación, sin buscar el pago después (paso 46). */
  const [pagoCreadoId, setPagoCreadoId] = useState<string | null>(null);
  const [resumenCreado, setResumenCreado] = useState<{
    nombre: string;
    telefono: string;
    monto: number;
    fechaStr: string;
    metodo: MetodoPago;
    concepto: ConceptoPago;
    placas: string[];
    periodos: string[];
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    setTocado(false);
    setTopeFecha(hoyISO());
    setTopeMes(mesHoyISO());
    setPagoCreadoId(null);
    setResumenCreado(null);
    if (pago) {
      setForm({
        clienteId: pago.clienteId,
        vehiculoIds: pago.vehiculoIds,
        concepto: pago.concepto,
        periodos: pago.periodos.length > 0 ? pago.periodos : [periodoDeFecha(new Date())],
        monto: pago.monto,
        metodoPago: pago.metodoPago,
        fechaPagoStr: pago.fechaPago.toDate().toISOString().slice(0, 10),
        referencia: pago.referencia ?? "",
        notas: pago.notas ?? "",
      });
      setMontoTocado(true);
    } else {
      setForm(vacio(clienteIdInicial));
      setMontoTocado(false);
    }
  }, [open, pago, clienteIdInicial]);

  /**
   * Respaldo para vehículos SIN `periodosPagados` (anteriores al paso 53): se leen SUS pagos del
   * servidor una vez al elegir el cliente, y con eso el adeudo se muestra exacto y el cobro graba
   * la lista completa (cobrar lo migra de paso). `null` = nada pendiente o aún no se pide;
   * `"error"` = no hubo conexión — en ese caso el diálogo BLOQUEA cobrar mensualidad a esos
   * vehículos (sin la lista no se puede verificar qué meses ya están pagados) y lo dice claro.
   */
  const [setsRespaldo, setSetsRespaldo] = useState<Map<string, string[]> | null>(null);
  const [respaldo, setRespaldo] = useState<"ocioso" | "cargando" | "error">("ocioso");

  const { errores, mostrar, limpiar, limpiarTodos } = useErroresCampo<CampoPago>();

  function update<K extends keyof PagoFormData>(key: K, value: PagoFormData[K]) {
    setTocado(true);
    limpiar(key === "fechaPagoStr" ? "fechaPago" : (key as CampoPago));
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  const vehiculosDelCliente = useMemo(() => vehiculos.filter((v) => v.clienteId === form.clienteId), [vehiculos, form.clienteId]);

  // Vehículos del cliente sin estado de cuenta inicializado — para ellos existe el respaldo.
  const idsSinInicializar = useMemo(
    () => vehiculosDelCliente.filter((v) => v.periodosPagados === undefined).map((v) => v.id),
    [vehiculosDelCliente],
  );

  useEffect(() => {
    if (!open || idsSinInicializar.length === 0) {
      setSetsRespaldo(null);
      setRespaldo("ocioso");
      return;
    }
    let cancelado = false;
    setRespaldo("cargando");
    leerSetsDePagosDesdeServidor(idsSinInicializar)
      .then((sets) => {
        if (cancelado) return;
        setSetsRespaldo(sets);
        setRespaldo("ocioso");
      })
      .catch((error: unknown) => {
        console.error("Sin conexión para leer los pagos del vehículo sin inicializar:", error);
        if (cancelado) return;
        setSetsRespaldo(null);
        setRespaldo("error");
      });
    return () => {
      cancelado = true;
    };
  }, [open, idsSinInicializar]);

  /**
   * Los meses YA pagados de un vehículo, desde el campo denormalizado o el respaldo — y si se
   * está EDITANDO un pago, como si ese pago no existiera (para poder re-ofrecer sus meses).
   * `undefined` = no se puede saber (sin inicializar y sin conexión): quien llama debe tratarlo
   * como "no verificable", nunca como "no debe nada".
   */
  function mesesPagadosDe(v: Vehiculo): string[] | undefined {
    const base = v.periodosPagados ?? setsRespaldo?.get(v.id);
    if (base === undefined) return undefined;
    if (pago && pago.concepto === "Mensualidad" && pago.vehiculoIds.includes(v.id)) {
      const delPago = new Set(pago.periodos);
      return base.filter((m) => !delPago.has(m));
    }
    return base;
  }

  // Si se cambia de cliente, se limpia cualquier vehículo seleccionado que ya no le pertenezca.
  useEffect(() => {
    setForm((prev) => {
      const filtrados = prev.vehiculoIds.filter((id) => vehiculosDelCliente.some((v) => v.id === id));
      return filtrados.length === prev.vehiculoIds.length ? prev : { ...prev, vehiculoIds: filtrados };
    });
  }, [vehiculosDelCliente]);

  // Sugerencia de monto: cuota total de los vehículos elegidos × número de meses — solo mientras
  // no se haya escrito un monto a mano, para no pisarle lo que ya capturó el Admin/Operador.
  useEffect(() => {
    if (montoTocado || form.concepto !== "Mensualidad") return;
    const cuotaTotal = form.vehiculoIds.reduce((sum, id) => sum + (vehiculos.find((v) => v.id === id)?.cuotaMensual ?? 0), 0);
    const sugerido = cuotaTotal * Math.max(form.periodos.length, 1);
    if (sugerido > 0) setForm((prev) => ({ ...prev, monto: sugerido }));
  }, [form.vehiculoIds, form.periodos, form.concepto, montoTocado, vehiculos]);

  function onConceptoChange(valor: ConceptoPago) {
    update("concepto", valor);
    if (valor === "Mensualidad" && form.periodos.length === 0) {
      update("periodos", [periodoDeFecha(new Date())]);
    }
  }

  function toggleVehiculo(id: string, marcado: boolean) {
    update("vehiculoIds", marcado ? [...form.vehiculoIds, id] : form.vehiculoIds.filter((v) => v !== id));
  }

  function actualizarPeriodo(indice: number, valor: string) {
    const copia = [...form.periodos];
    copia[indice] = valor;
    update("periodos", copia);
  }

  function agregarPeriodo() {
    update("periodos", [...form.periodos, periodoDeFecha(new Date())]);
  }

  function quitarPeriodo(indice: number) {
    update(
      "periodos",
      form.periodos.filter((_, i) => i !== indice),
    );
  }

  /** El adeudo de TODAS las unidades del cliente elegido — antes solo se calculaba de las ya
   *  marcadas, o sea que había que saber de antemano quién debía (paso 46). */
  const adeudosDelCliente = useMemo(() => {
    if (!periodoHoy || !form.clienteId) return [];
    return vehiculosDelCliente
      .map((v) => ({ vehiculo: v, estado: estadoCuentaVehiculo(v, periodoHoy, mesesPagadosDe(v)) }))
      .filter((r) => r.estado.mesesAtrasados > 0);
    // mesesPagadosDe depende de setsRespaldo y pago, que están en la lista; la función en sí es estable por render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehiculosDelCliente, periodoHoy, pago, form.clienteId, setsRespaldo]);

  const adeudoTotal = adeudosDelCliente.reduce((sum, r) => sum + r.estado.montoAdeudado, 0);
  /** «Cobrar todo» solo cuando TODAS las unidades deben exactamente los mismos meses: el pago
   *  guarda UNA lista de meses para todos sus vehículos, y con historiales dispares esa lista
   *  marcaría de pagado un mes que alguna unidad ya tenía cubierto. En ese caso, se cobra por
   *  unidad (un toque cada una) y cada pago queda exacto. */
  const cobrarTodoAplica =
    adeudosDelCliente.length > 1 &&
    adeudosDelCliente.every(
      (r) => r.estado.periodosVencidos.join(",") === adeudosDelCliente[0].estado.periodosVencidos.join(","),
    );

  /** Autollena vehículos + meses + monto REAL adeudado (no la sugerencia cuota×meses). */
  function cobrarAdeudo(filas: typeof adeudosDelCliente) {
    setTocado(true);
    setMontoTocado(true);
    limpiarTodos();
    setForm((prev) => ({
      ...prev,
      concepto: "Mensualidad",
      vehiculoIds: filas.map((f) => f.vehiculo.id),
      periodos: [...new Set(filas.flatMap((f) => f.estado.periodosVencidos))].sort(),
      monto: filas.reduce((sum, f) => sum + f.estado.montoAdeudado, 0),
    }));
  }

  /**
   * Meses que YA tienen un pago de mensualidad registrado, por vehículo (excluyendo el pago que
   * se está editando). Desde el paso 53 sale del `periodosPagados` del vehículo (o del respaldo
   * leído del servidor) — es el candado que impide cobrar dos veces el mismo mes, y esa
   * invariante es la que hace correcto todo el estado de cuenta denormalizado. Un vehículo cuyo
   * estado no se puede saber NO aparece en el mapa, y `validar()` lo bloquea explícitamente.
   */
  const periodosYaCobrados = useMemo(() => {
    const porVehiculo = new Map<string, Set<string>>();
    vehiculosDelCliente.forEach((v) => {
      const meses = mesesPagadosDe(v);
      if (meses !== undefined) porVehiculo.set(v.id, new Set(meses));
    });
    return porVehiculo;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehiculosDelCliente, pago, setsRespaldo]);

  /** Devuelve TODOS los problemas de una vez, no el primero. */
  function validar(): Partial<Record<CampoPago, string>> {
    const err: Partial<Record<CampoPago, string>> = {};
    if (!form.clienteId) err.clienteId = "Selecciona el cliente.";
    if (form.concepto === "Mensualidad") {
      // El cálculo de cartera (facturacion.ts) indexa los pagos EXCLUSIVAMENTE por vehículo. Una
      // mensualidad sin vehículos marcados se guardaba, se veía en el expediente… y no abonaba a
      // ningún adeudo: el cliente seguía apareciendo como moroso de ese mes. Dinero cobrado que el
      // sistema no reconocía.
      if (form.vehiculoIds.length === 0) {
        err.vehiculoIds = "Marca al menos un vehículo: el adeudo se lleva por unidad, así que una mensualidad sin vehículo no le abona a nadie.";
      }
      if (form.periodos.length === 0 || form.periodos.some((p) => !p)) err.periodos = "Elige el mes (o meses) que cubre este pago.";
      else if (new Set(form.periodos).size !== form.periodos.length) err.periodos = "Hay un mes repetido en la lista.";

      // Antes solo se revisaba que no hubiera un mes repetido DENTRO de este formulario, nunca
      // contra los pagos ya registrados. El duplicado entraba al total cobrado del mes pero el
      // adeudo no se movía, y nadie se enteraba.
      const yaPagados: string[] = [];
      form.vehiculoIds.forEach((vehiculoId) => {
        const meses = periodosYaCobrados.get(vehiculoId);
        if (!meses) return;
        const placas = vehiculos.find((v) => v.id === vehiculoId)?.placas ?? vehiculoId;
        form.periodos.filter((periodo) => meses.has(periodo)).forEach((periodo) => yaPagados.push(`${placas} · ${etiquetaPeriodo(periodo)}`));
      });
      if (!err.periodos && yaPagados.length > 0) {
        err.periodos = `Estos meses ya están pagados: ${yaPagados.join(" — ")}. Quítalos de la lista o corrige el pago anterior.`;
      }

      // Vehículo sin estado de cuenta inicializado Y sin conexión para leerlo: no se puede
      // verificar qué meses ya están pagados, así que no se cobra a ciegas (paso 53).
      const noVerificables = form.vehiculoIds.filter(
        (id) => vehiculosDelCliente.some((v) => v.id === id && v.periodosPagados === undefined) && !setsRespaldo?.has(id),
      );
      if (!err.vehiculoIds && noVerificables.length > 0) {
        const placas = noVerificables.map((id) => vehiculos.find((v) => v.id === id)?.placas ?? id).join(", ");
        err.vehiculoIds =
          respaldo === "cargando"
            ? `Espera un momento: se está leyendo el estado de cuenta de ${placas}.`
            : `Sin conexión no se puede verificar el estado de cuenta de ${placas}. Recupera la señal e intenta de nuevo, o inicializa el estado de cuenta en Finanzas.`;
      }
    }
    if (!form.monto || form.monto <= 0) err.monto = "El monto debe ser mayor a cero.";
    if (!form.fechaPagoStr) err.fechaPago = "Selecciona la fecha del pago.";
    return err;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const err = validar();
    if (mostrar(err)) {
      const campos = Object.keys(err) as CampoPago[];
      toast.error(
        campos.length === 1 ? `Falta corregir: ${ETIQUETAS_CAMPO[campos[0]]}.` : `Faltan ${campos.length} campos por corregir.`,
      );
      return;
    }
    limpiarTodos();
    if (!firebaseUser) {
      toast.error("No se pudo identificar tu sesión — vuelve a iniciar sesión e intenta de nuevo.");
      return;
    }

    setGuardando(true);
    try {
      const datosLimpios: PagoFormData = {
        ...form,
        referencia: form.referencia?.trim() || undefined,
        notas: form.notas?.trim() || undefined,
      };

      if (esEdicion && pago) {
        // Recalcula el estado de cuenta de los vehículos afectados desde el servidor (pide conexión).
        await actualizarPago(pago, datosLimpios);
        toast.success("Pago actualizado y estado de cuenta al día.");
        onOpenChange(false);
      } else {
        // Para vehículos aún sin inicializar va la lista COMPLETA leída del servidor: cobrar los migra.
        const setsAbsolutos = new Map<string, string[]>();
        datosLimpios.vehiculoIds.forEach((id) => {
          const v = vehiculosDelCliente.find((x) => x.id === id);
          const respaldoDeEste = setsRespaldo?.get(id);
          if (v && v.periodosPagados === undefined && respaldoDeEste) setsAbsolutos.set(id, respaldoDeEste);
        });
        const nuevoId = await registrarPago(datosLimpios, firebaseUser.uid, setsAbsolutos.size > 0 ? setsAbsolutos : undefined);
        toast.success("Pago registrado.");
        // No se cierra: el mismo diálogo queda listo para el comprobante y la confirmación.
        const cliente = clientes.find((c) => c.id === form.clienteId);
        setResumenCreado({
          nombre: cliente?.nombreCompleto ?? "",
          telefono: (cliente?.telefono ?? "").replace(/\D/g, ""),
          monto: form.monto,
          fechaStr: form.fechaPagoStr,
          metodo: form.metodoPago,
          concepto: form.concepto,
          placas: form.vehiculoIds
            .map((id) => vehiculos.find((v) => v.id === id)?.placas)
            .filter((placa): placa is string => !!placa),
          periodos: form.concepto === "Mensualidad" ? form.periodos : [],
        });
        setPagoCreadoId(nuevoId);
        setTocado(false);
      }
      onSaved?.();
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error && error.message.includes("conexión") ? error.message : "No se pudo guardar el pago. Revisa tu conexión a Firebase e intenta de nuevo.");
    } finally {
      setGuardando(false);
    }
  }

  const guarda = useCierreSeguro(tocado && !guardando, onOpenChange);

  return (
    <Dialog open={open} onOpenChange={guarda.alCambiarApertura}>
      <DialogContent
        className="w-[96vw] max-h-[96vh] overflow-y-auto rounded-2xl border-slate-200/90 p-6 shadow-2xl dark:border-slate-800 sm:max-w-2xl sm:rounded-3xl sm:p-7"
        // Al abrir, el foco va al selector de cliente, que es por donde empieza el registro del pago.
        onOpenAutoFocus={(evento) => {
          evento.preventDefault();
          document.getElementById("clienteId")?.focus();
        }}
      >
        {pagoCreadoId && resumenCreado ? (
          <div className="space-y-4">
            <CabeceraDialogo
              icono={CheckCircle2}
              titulo="Pago registrado"
              descripcion="Adjunta el comprobante si lo hay, o mándale la confirmación al cliente."
            />

            <div className="space-y-1 rounded-2xl border border-emerald-600/25 bg-emerald-500/5 p-4">
              <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400">{formatMoneda(resumenCreado.monto)}</p>
              <p className="text-sm font-medium">{resumenCreado.nombre}</p>
              <p className="text-xs text-muted-foreground">
                {CONCEPTO_PAGO_LABELS[resumenCreado.concepto]} · {METODO_PAGO_LABELS[resumenCreado.metodo]} · {resumenCreado.fechaStr}
                {resumenCreado.placas.length > 0 && <> · {resumenCreado.placas.join(", ")}</>}
                {resumenCreado.periodos.length > 0 && <> · {resumenCreado.periodos.map(etiquetaPeriodo).join(", ")}</>}
              </p>
            </div>

            <EvidenciasSection
              parentCollection={COLLECTIONS.PAGOS}
              parentId={pagoCreadoId}
              grupos={GRUPOS_EVIDENCIAS_PAGO}
              titulo="Comprobante"
              descripcion="La foto de la transferencia o el voucher, pegada a este pago."
            />

            <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 dark:border-slate-800 sm:flex-row sm:justify-end">
              {resumenCreado.telefono && (
                <Button asChild variant="outline" className="gap-2 rounded-xl">
                  <a
                    id="confirmar-whatsapp"
                    href={`https://wa.me/52${resumenCreado.telefono}?text=${encodeURIComponent(
                      `Buenas tardes ${resumenCreado.nombre}, le confirmamos su pago de ${formatMoneda(resumenCreado.monto)}` +
                        ` (${METODO_PAGO_LABELS[resumenCreado.metodo]}) del ${resumenCreado.fechaStr}` +
                        ` por ${CONCEPTO_PAGO_LABELS[resumenCreado.concepto]}` +
                        (resumenCreado.placas.length > 0 ? ` de su(s) unidad(es) ${resumenCreado.placas.join(", ")}` : "") +
                        (resumenCreado.periodos.length > 0 ? ` — mes(es): ${resumenCreado.periodos.map(etiquetaPeriodo).join(", ")}` : "") +
                        `. ¡Gracias! — KOTAN Seguridad Digital`,
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink className="h-4 w-4" />
                    Confirmar por WhatsApp
                  </a>
                </Button>
              )}
              <Button type="button" onClick={() => onOpenChange(false)} className="rounded-xl">
                Listo
              </Button>
            </div>
          </div>
        ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <CabeceraDialogo
            icono={Wallet}
            titulo={esEdicion ? "Editar pago" : "Registrar pago"}
            descripcion={
              esEdicion ? "Corrige los datos de este pago." : "Registra un cobro y a qué cliente/vehículo(s) corresponde."
            }
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <CampoFormulario
              etiqueta="Cliente"
              htmlFor="clienteId"
              obligatorio
              error={errores.clienteId}
              className="sm:col-span-2"
            >
              <SelectorBuscable
                id="clienteId"
                valor={form.clienteId}
                opciones={clientes.map((c) => ({
                  valor: c.id,
                  etiqueta: c.nombreCompleto,
                  detalle: c.empresaRazonSocial || undefined,
                }))}
                placeholder="Selecciona un cliente"
                textoVacio="Ningún cliente coincide."
                onCambio={(v) => update("clienteId", v)}
                {...propsInvalido("clienteId", errores.clienteId)}
              />
            </CampoFormulario>

            {/* El adeudo del cliente, ANTES de marcar nada: quién debe, cuánto y qué meses — y un
                «Cobrar» que llena vehículos + meses + monto real en un toque (paso 46). */}
            {form.clienteId && !esEdicion && adeudosDelCliente.length > 0 && (
              <div className="space-y-2 rounded-xl border border-warning/30 bg-warning/5 p-3 sm:col-span-2" data-adeudo-cliente="">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-warning">
                    Adeudo de este cliente: {formatMoneda(adeudoTotal)}
                  </p>
                  {cobrarTodoAplica && (
                    <Button type="button" size="sm" variant="secondary" onClick={() => cobrarAdeudo(adeudosDelCliente)} className="h-7 rounded-lg px-2.5 text-[11px] font-semibold">
                      Cobrar todo
                    </Button>
                  )}
                </div>
                <div className="space-y-1">
                  {adeudosDelCliente.map(({ vehiculo, estado }) => (
                    <div key={vehiculo.id} className="flex items-center justify-between gap-2 text-xs">
                      <span className="min-w-0">
                        <span className="font-mono font-semibold">{vehiculo.placas}</span>{" "}
                        <span className="text-muted-foreground">
                          debe {estado.mesesAtrasados} mes{estado.mesesAtrasados === 1 ? "" : "es"} (
                          {estado.periodosVencidos.map(etiquetaPeriodo).join(", ")}) — {formatMoneda(estado.montoAdeudado)}
                        </span>
                      </span>
                      <Button type="button" size="sm" variant="outline" onClick={() => cobrarAdeudo([{ vehiculo, estado }])} className="h-7 shrink-0 rounded-lg px-2.5 text-[11px] font-semibold">
                        Cobrar
                      </Button>
                    </div>
                  ))}
                </div>
                {adeudosDelCliente.length > 1 && !cobrarTodoAplica && (
                  <p className="text-[11px] text-muted-foreground">
                    Deben meses distintos: cóbralas una por una para que cada pago quede exacto.
                  </p>
                )}
              </div>
            )}
            {form.clienteId && !esEdicion && adeudosDelCliente.length === 0 && periodoHoy && (
              <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 sm:col-span-2">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                Este cliente está al corriente — no debe ninguna mensualidad.
              </p>
            )}

            <div className="space-y-1.5 sm:col-span-2" id="vehiculoIds" tabIndex={-1} role="group" aria-labelledby="vehiculoIds-label">
              <Label id="vehiculoIds-label" className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Vehículos que cubre {form.concepto === "Mensualidad" ? "*" : "(opcional)"}</Label>
              {!form.clienteId && <p className="text-xs text-muted-foreground">Primero elige el cliente.</p>}
              {form.clienteId && vehiculosDelCliente.length === 0 && (
                <p className="text-xs text-muted-foreground">Este cliente no tiene vehículos registrados.</p>
              )}
              {vehiculosDelCliente.length > 0 && (
                <div className="max-h-36 space-y-1 overflow-y-auto rounded-md border p-2">
                  {vehiculosDelCliente.map((v) => (
                    <label key={v.id} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-accent">
                      <Checkbox checked={form.vehiculoIds.includes(v.id)} onCheckedChange={(marcado) => toggleVehiculo(v.id, marcado)} />
                      {v.placas} — {v.marca} {v.modelo}
                      {!v.cuotaMensual && <span className="text-xs text-muted-foreground">(sin cuota)</span>}
                    </label>
                  ))}
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                {form.concepto === "Mensualidad"
                  ? "Obligatorio en mensualidades: el adeudo se lleva por unidad, así que un pago sin vehículo marcado no descuenta de ningún mes."
                  : "Déjalo vacío si es un pago general del cliente, no ligado a un vehículo en particular."}
              </p>
              <CampoError campo="vehiculoIds" mensaje={errores.vehiculoIds} />
            </div>

            <CampoFormulario
              etiqueta="Concepto"
              htmlFor="concepto"
            >
              <Select value={form.concepto} onValueChange={(v) => onConceptoChange(v as ConceptoPago)}>
                <SelectTrigger id="concepto" className={SELECT_CLS}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CONCEPTOS_PAGO.map((c) => (
                    <SelectItem key={c} value={c}>
                      {CONCEPTO_PAGO_LABELS[c]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </CampoFormulario>

            <CampoFormulario
              etiqueta="Método de pago"
              htmlFor="metodoPago"
            >
              <Select value={form.metodoPago} onValueChange={(v) => update("metodoPago", v as MetodoPago)}>
                <SelectTrigger id="metodoPago" className={SELECT_CLS}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {METODOS_PAGO.map((m) => (
                    <SelectItem key={m} value={m}>
                      {METODO_PAGO_LABELS[m]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </CampoFormulario>

            {form.concepto === "Mensualidad" && (
              <div className="space-y-1.5 sm:col-span-2" id="periodos" tabIndex={-1} role="group" aria-labelledby="periodos-label">
                <Label id="periodos-label" className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Meses que cubre este pago *</Label>
                <div className="space-y-2">
                  {form.periodos.map((periodo, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <Input
                        type="month"
                        value={periodo}
                        max={topeMes}
                        onChange={(e) => actualizarPeriodo(i, e.target.value)}
                        {...propsInvalido("periodos", errores.periodos)}
                       className={CAMPO_CLS} />
                      {form.periodos.length > 1 && (
                        <Button type="button" variant="ghost" size="icon" onClick={() => quitarPeriodo(i)}>
                          <X className="h-4 w-4" />
                          <span className="sr-only">Quitar mes</span>
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
                <Button type="button" variant="outline" size="sm" onClick={agregarPeriodo}>
                  <Plus className="h-3.5 w-3.5" />
                  Agregar otro mes
                </Button>
                <CampoError campo="periodos" mensaje={errores.periodos} />
              </div>
            )}

            <CampoFormulario
              etiqueta="Monto (MXN)"
              htmlFor="monto"
              icono={DollarSign}
              obligatorio
              error={errores.monto}
            >
              <Input
                id="monto"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                value={form.monto || ""}
                onChange={(e) => {
                  setMontoTocado(true);
                  update("monto", Number(e.target.value));
                }}
                {...propsInvalido("monto", errores.monto)}
               className={CAMPO_CLS} />
            </CampoFormulario>

            <CampoFormulario
              etiqueta="Fecha de pago"
              htmlFor="fechaPago"
              icono={Calendar}
              obligatorio
              error={errores.fechaPago}
            >
              <Input
                id="fechaPago"
                type="date"
                value={form.fechaPagoStr}
                max={topeFecha}
                onChange={(e) => update("fechaPagoStr", e.target.value)}
                {...propsInvalido("fechaPago", errores.fechaPago)}
               className={CAMPO_CLS} />
            </CampoFormulario>

            <CampoFormulario
              etiqueta="Referencia (folio, transferencia, etc.)"
              htmlFor="referencia"
              icono={Receipt}
              className="sm:col-span-2"
            >
              <Input id="referencia" autoComplete="off" value={form.referencia} onChange={(e) => update("referencia", e.target.value)}  className={CAMPO_CLS} />
            </CampoFormulario>

            <CampoFormulario
              etiqueta="Notas"
              htmlFor="notas"
              className="sm:col-span-2"
            >
              <Textarea id="notas" value={form.notas} onChange={(e) => update("notas", e.target.value)} rows={2}  className={CAMPO_CLS} />
            </CampoFormulario>
          </div>

          {esEdicion && pago && (
            <EvidenciasSection
              parentCollection={COLLECTIONS.PAGOS}
              parentId={pago.id}
              grupos={GRUPOS_EVIDENCIAS_PAGO}
              titulo="Comprobante"
              descripcion="La foto de la transferencia o el voucher, pegada a este pago."
            />
          )}

          <PieFormulario>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={guardando} className="h-10 rounded-xl px-4 text-xs font-medium">
              Cancelar
            </Button>
            <Button type="submit" disabled={guardando} className="h-10 gap-2 rounded-xl px-5 text-xs font-semibold">
              {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {esEdicion ? "Guardar cambios" : "Registrar pago"}
            </Button>
          </PieFormulario>
        </form>
        )}
      </DialogContent>

      <ConfirmarDescarte
        open={guarda.confirmandoDescarte}
        onOpenChange={guarda.setConfirmandoDescarte}
        onDescartar={guarda.descartar}
        que="el registro del pago"
      />
    </Dialog>
  );
}
