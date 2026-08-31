import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Calendar, DollarSign, Loader2, Plus, Receipt, Save, Wallet, X } from "lucide-react";
import { toast } from "sonner";

import { CampoError, propsInvalido } from "@/components/common/CampoError";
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
import { useErroresCampo } from "@/hooks/useErroresCampo";
import { actualizarPago, registrarPago, type PagoFormData } from "@/services/pagoService";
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

interface PaymentFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null = registrando un pago nuevo; un Pago = editándolo. */
  pago: Pago | null;
  clientes: Cliente[];
  vehiculos: Vehiculo[];
  pagos: Pago[];
  /** "YYYY-MM" de hoy, calculado por FinancePage (ver nota de pureza en facturacion.ts). null mientras carga. */
  periodoHoy: string | null;
  /** Si se abre desde la fila de un cliente en "Estado de cuenta", precarga ese cliente. */
  clienteIdInicial?: string;
  onSaved?: () => void;
}

export function PaymentFormDialog({ open, onOpenChange, pago, clientes, vehiculos, pagos, periodoHoy, clienteIdInicial, onSaved }: PaymentFormDialogProps) {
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

  useEffect(() => {
    if (!open) return;
    setTocado(false);
    setTopeFecha(hoyISO());
    setTopeMes(mesHoyISO());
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

  const { errores, mostrar, limpiar, limpiarTodos } = useErroresCampo<CampoPago>();

  function update<K extends keyof PagoFormData>(key: K, value: PagoFormData[K]) {
    setTocado(true);
    limpiar(key === "fechaPagoStr" ? "fechaPago" : (key as CampoPago));
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  const vehiculosDelCliente = useMemo(() => vehiculos.filter((v) => v.clienteId === form.clienteId), [vehiculos, form.clienteId]);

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

  const resumenAdeudo = useMemo(() => {
    if (!periodoHoy || form.vehiculoIds.length === 0) return [];
    return form.vehiculoIds
      .map((id) => vehiculos.find((v) => v.id === id))
      .filter((v): v is Vehiculo => !!v)
      .map((v) => ({
        vehiculo: v,
        estado: estadoCuentaVehiculo(
          v,
          pagos.filter((p) => p.vehiculoIds.includes(v.id) && p.id !== pago?.id),
          periodoHoy,
        ),
      }))
      .filter((r) => r.estado.mesesAtrasados > 0);
  }, [form.vehiculoIds, vehiculos, pagos, periodoHoy, pago]);

  /**
   * Meses que YA tienen un pago de mensualidad registrado, por vehículo (excluyendo el pago que se
   * está editando). El componente ya recibía `pagos` completo y lo usaba para el adeudo sugerido;
   * solo faltaba usarlo también para no cobrar dos veces.
   */
  const periodosYaCobrados = useMemo(() => {
    const porVehiculo = new Map<string, Set<string>>();
    pagos
      .filter((p) => p.concepto === "Mensualidad" && p.id !== pago?.id)
      .forEach((p) =>
        p.vehiculoIds.forEach((vId) => {
          const meses = porVehiculo.get(vId) ?? new Set<string>();
          p.periodos.forEach((periodo) => meses.add(periodo));
          porVehiculo.set(vId, meses);
        }),
      );
    return porVehiculo;
  }, [pagos, pago]);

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
        await actualizarPago(pago.id, datosLimpios);
        toast.success("Pago actualizado.");
      } else {
        await registrarPago(datosLimpios, firebaseUser.uid);
        toast.success("Pago registrado.");
      }
      onOpenChange(false);
      onSaved?.();
    } catch (error) {
      console.error(error);
      toast.error("No se pudo guardar el pago. Revisa tu conexión a Firebase e intenta de nuevo.");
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
              <Select value={form.clienteId} onValueChange={(v) => update("clienteId", v)}>
                <SelectTrigger id="clienteId" {...propsInvalido("clienteId", errores.clienteId)}>
                  <SelectValue placeholder="Selecciona un cliente" />
                </SelectTrigger>
                <SelectContent>
                  {clientes.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.nombreCompleto}
                      {c.empresaRazonSocial ? ` — ${c.empresaRazonSocial}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </CampoFormulario>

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

            {resumenAdeudo.length > 0 && (
              <div className="space-y-1 rounded-md border bg-muted/20 p-3 text-xs sm:col-span-2">
                {resumenAdeudo.map(({ vehiculo, estado }) => (
                  <p key={vehiculo.id}>
                    <span className="font-medium">{vehiculo.placas}</span> debe {estado.mesesAtrasados} mes{estado.mesesAtrasados === 1 ? "" : "es"} (
                    {estado.periodosVencidos.map(etiquetaPeriodo).join(", ")}) — {formatMoneda(estado.montoAdeudado)}
                  </p>
                ))}
              </div>
            )}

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
