import { CheckCircle2, Loader2, MessageCircle, Phone, Wallet } from "lucide-react";

import { BadgeEstatus } from "@/components/common/BadgeEstatus";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Cliente } from "@/types";
import { formatearTelefono, formatMoneda, soloDigitos } from "@/utils/format";
import { resumenAdeudo } from "./adeudo";
import type { DatosExpediente } from "./useExpedienteCliente";

const PALABRAS_SUELTAS = new Set(["de", "del", "la", "las", "los", "el", "y"]);

/** Iniciales y no la foto: la foto sale de la INE, y es de «Datos personales». */
function iniciales(nombre: string): string {
  const palabras = nombre.trim().split(/\s+/).filter((p) => !PALABRAS_SUELTAS.has(p.toLowerCase()));
  return palabras.slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "K";
}

interface CabeceraExpedienteProps {
  cliente: Cliente;
  datos: DatosExpediente;
  onWhatsApp: () => void;
  onRegistrarPago?: () => void;
}

/** Lo que sirve para operar: quién es, cómo se le llama y si debe. Nada personal. */
export function CabeceraExpediente({ cliente, datos, onWhatsApp, onRegistrarPago }: CabeceraExpedienteProps) {
  const telefono = soloDigitos(cliente.telefono);
  const titulo = cliente.empresaRazonSocial || cliente.nombreCompleto;
  const contacto = cliente.empresaRazonSocial && cliente.empresaRazonSocial !== cliente.nombreCompleto ? cliente.nombreCompleto : null;

  return (
    <section className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border bg-card p-3 shadow-sm sm:p-4">
      <div
        aria-hidden
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent text-base font-extrabold text-accent-foreground sm:h-14 sm:w-14 sm:text-lg"
      >
        {iniciales(titulo)}
      </div>

      <div className="min-w-0 flex-1 basis-56 space-y-2">
        <div className="space-y-1">
          <h2 className="break-words text-lg font-bold leading-tight tracking-tight sm:text-xl">{titulo}</h2>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            {contacto && <span className="mr-0.5">{contacto}</span>}
            <Badge variant="secondary" className="text-[11px]">
              {cliente.tipoCliente}
            </Badge>
            <BadgeEstatus texto={cliente.estatus} tono={cliente.estatus === "Activo" ? "activo" : "inactivo"} />
          </div>
        </div>
        {telefono ? (
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={onWhatsApp} className="h-10 text-primary lg:h-8">
              <MessageCircle />
              WhatsApp
            </Button>
            <Button asChild size="sm" variant="outline" className="h-10 lg:h-8">
              <a href={`tel:${telefono}`} aria-label={`Llamar al ${formatearTelefono(cliente.telefono)}`}>
                <Phone />
                <span className="sm:hidden">Llamar</span>
                <span className="hidden font-mono sm:inline">{formatearTelefono(cliente.telefono)}</span>
              </a>
            </Button>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">Sin teléfono registrado.</p>
        )}
      </div>

      <Adeudo datos={datos} onRegistrarPago={onRegistrarPago} />
    </section>
  );
}

/** «¿Este cliente debe?», la pregunta más frecuente de una oficina de cobranza. */
function Adeudo({ datos: { cargando, fallo, cuentaCliente, unidades }, onRegistrarPago }: { datos: DatosExpediente; onRegistrarPago?: () => void }) {
  if (fallo) return null;
  if (cargando || !cuentaCliente) {
    return (
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        Calculando adeudo…
      </p>
    );
  }
  if (cuentaCliente.vehiculosFacturables === 0) return null; // «Cuota mensual: —» ya lo dice abajo.
  // Nunca una cifra a medias: el aviso de Finanzas lo arregla en un clic (paso 53).
  if (cuentaCliente.vehiculosSinCalcular > 0) {
    return <p className="max-w-52 text-xs text-muted-foreground">Adeudo sin calcular: inicializa el estado de cuenta en Finanzas.</p>;
  }
  if (cuentaCliente.alCorriente) {
    return (
      <p className="flex items-center gap-1.5 text-sm font-semibold text-success">
        <CheckCircle2 className="h-4 w-4" />
        Al corriente
      </p>
    );
  }
  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 sm:w-auto" data-adeudo="">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wide text-destructive">Adeudo</p>
        <p className="text-lg font-extrabold leading-tight text-destructive">{formatMoneda(cuentaCliente.montoAdeudado)}</p>
        <p className="text-[11px] text-muted-foreground">{resumenAdeudo(unidades)}</p>
      </div>
      {onRegistrarPago && (
        <Button type="button" size="sm" onClick={onRegistrarPago} className="h-10 lg:h-8">
          <Wallet />
          Registrar pago
        </Button>
      )}
    </div>
  );
}
