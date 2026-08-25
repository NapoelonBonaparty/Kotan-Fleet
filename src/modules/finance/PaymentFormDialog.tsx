import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/AuthContext";
import { actualizarPago, registrarPago, type PagoFormData } from "@/services/pagoService";
import { CONCEPTO_PAGO_LABELS, CONCEPTOS_PAGO, METODO_PAGO_LABELS, METODOS_PAGO, type Cliente, type ConceptoPago, type MetodoPago, type Pago, type Vehiculo } from "@/types";
import { estadoCuentaVehiculo, etiquetaPeriodo, periodoDeFecha } from "@/utils/facturacion";
import { formatMoneda } from "@/utils/format";

const vacio = (clienteIdInicial?: string): PagoFormData => ({
  clienteId: clienteIdInicial ?? "",
  vehiculoIds: [],
  concepto: "Mensualidad",
  periodos: [periodoDeFecha(new Date())],
  monto: 0,
  metodoPago: "Efectivo",
  fechaPagoStr: new Date().toISOString().slice(0, 10),
  referencia: "",
  notas: "",
});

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
  const esEdicion = !!pago;

  useEffect(() => {
    if (!open) return;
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

  function update<K extends keyof PagoFormData>(key: K, value: PagoFormData[K]) {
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

  function validar(): string | null {
    if (!form.clienteId) return "Selecciona el cliente.";
    if (form.concepto === "Mensualidad") {
      if (form.periodos.length === 0 || form.periodos.some((p) => !p)) return "Elige el mes (o meses) que cubre este pago.";
      if (new Set(form.periodos).size !== form.periodos.length) return "Hay un mes repetido en la lista.";
    }
    if (!form.monto || form.monto <= 0) return "El monto debe ser mayor a cero.";
    if (!form.fechaPagoStr) return "Selecciona la fecha del pago.";
    return null;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const error = validar();
    if (error) {
      toast.error(error);
      return;
    }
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>{esEdicion ? "Editar pago" : "Registrar pago"}</DialogTitle>
            <DialogDescription>
              {esEdicion ? "Corrige los datos de este pago." : "Registra un cobro y a qué cliente/vehículo(s) corresponde."}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="clienteId">Cliente *</Label>
              <Select value={form.clienteId} onValueChange={(v) => update("clienteId", v)}>
                <SelectTrigger id="clienteId">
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
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label>Vehículos que cubre (opcional)</Label>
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
              <p className="text-xs text-muted-foreground">Déjalo vacío si es un pago general del cliente, no ligado a un vehículo en particular.</p>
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

            <div className="space-y-1.5">
              <Label htmlFor="concepto">Concepto</Label>
              <Select value={form.concepto} onValueChange={(v) => onConceptoChange(v as ConceptoPago)}>
                <SelectTrigger id="concepto">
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
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="metodoPago">Método de pago</Label>
              <Select value={form.metodoPago} onValueChange={(v) => update("metodoPago", v as MetodoPago)}>
                <SelectTrigger id="metodoPago">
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
            </div>

            {form.concepto === "Mensualidad" && (
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Meses que cubre este pago *</Label>
                <div className="space-y-2">
                  {form.periodos.map((periodo, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <Input type="month" value={periodo} onChange={(e) => actualizarPeriodo(i, e.target.value)} required />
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
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="monto">Monto (MXN) *</Label>
              <Input
                id="monto"
                type="number"
                min={0}
                step="0.01"
                value={form.monto || ""}
                onChange={(e) => {
                  setMontoTocado(true);
                  update("monto", Number(e.target.value));
                }}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="fechaPago">Fecha de pago</Label>
              <Input id="fechaPago" type="date" value={form.fechaPagoStr} onChange={(e) => update("fechaPagoStr", e.target.value)} required />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="referencia">Referencia (folio, transferencia, etc.)</Label>
              <Input id="referencia" value={form.referencia} onChange={(e) => update("referencia", e.target.value)} />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="notas">Notas</Label>
              <Textarea id="notas" value={form.notas} onChange={(e) => update("notas", e.target.value)} rows={2} />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={guardando}>
              Cancelar
            </Button>
            <Button type="submit" disabled={guardando}>
              {guardando && <Loader2 className="h-4 w-4 animate-spin" />}
              {esEdicion ? "Guardar cambios" : "Registrar pago"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
