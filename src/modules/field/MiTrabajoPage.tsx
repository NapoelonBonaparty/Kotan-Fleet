import { useEffect, useMemo, useState } from "react";
import { CalendarClock, CheckCircle2, ClipboardList, CloudOff, MapPin, Radio, UserRound, Wrench } from "lucide-react";

import { BarraConexion } from "@/components/common/BarraConexion";
import { CargandoBloque } from "@/components/common/CargandoKotan";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageContainer } from "@/components/layout/PageContainer";
import { useAuth } from "@/context/AuthContext";
import { cn } from "@/lib/utils";
import { InstalacionDialog } from "@/modules/field/InstalacionDialog";
import { SelectorBuscable } from "@/components/common/SelectorBuscable";
import { subscribeClientes } from "@/services/clienteService";
import { listarStaffActivo } from "@/services/usuarioService";
import { subscribeMantenimientosOperativos } from "@/services/mantenimientoService";
import { subscribeVehiculos } from "@/services/vehiculoService";
import { formatFecha } from "@/utils/format";
import { TIPO_SERVICIO_MANTENIMIENTO_LABELS, type Cliente, type Mantenimiento, type Usuario, type Vehiculo } from "@/types";

/**
 * «Mi trabajo» — lo que ve el instalador al abrir la app en su celular (paso 49).
 *
 * QUÉ PROBLEMA RESUELVE: hasta ahora el técnico entraba al Dashboard del negocio (cartera vencida,
 * cobros del mes, clientes activos) y de ahí tenía que ir a Mantenimientos, filtrar en una tabla
 * pensada para escritorio y buscarse a sí mismo. Nada de eso es su trabajo. Aquí ve UNA cosa: las
 * órdenes que le tocan, en tarjetas del tamaño del pulgar, ordenadas por fecha.
 *
 * QUÉ NO HACE: no es un módulo nuevo de datos. Lee los MISMOS mantenimientos, vehículos y clientes
 * que ya existen. Cero colecciones nuevas, cero reglas nuevas.
 *
 * ── LA MISMA PANTALLA SIRVE A LOS DOS LADOS (paso 50) ─────────────────────────────────────────
 * El TÉCNICO ve solo lo suyo (`tecnicoId === su uid`). La OFICINA (Admin/Operador) ve el trabajo
 * de TODOS, con un filtro por persona. Es la misma pantalla a propósito y no una copia: lo que el
 * jefe supervisa tiene que ser exactamente lo que el instalador ve, o acaban discutiendo sobre dos
 * versiones distintas de la misma orden. Duplicar el archivo habría garantizado que se separaran.
 *
 * Y la oficina ve algo que su tabla de Mantenimientos NO puede mostrar: las órdenes cerradas sin
 * señal cuyo GPS todavía no se enlazó (`enlaceGpsPendiente`). Dicen COMPLETADO pero el equipo aún
 * no figura instalado — es justo el hueco donde se pierde el rastro de un GPS.
 */

/** Los estados que le importan al instalador, en el orden en que los quiere ver. */
const ORDEN_ESTATUS = { PENDIENTE: 0, EN_PROCESO: 1, COMPLETADO: 2 } as const;

export default function MiTrabajoPage() {
  const { usuario } = useAuth();
  const [mantenimientos, setMantenimientos] = useState<Mantenimiento[]>([]);
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [cargando, setCargando] = useState(true);
  /** "Ahora" para decidir qué órdenes están vencidas. Se fija al llegar cada instantánea. */
  const [horaCorte, setHoraCorte] = useState(0);
  const [ordenAbierta, setOrdenAbierta] = useState<Mantenimiento | null>(null);
  /** Solo para la oficina: la lista de técnicos y por cuál está filtrando. "" = todos. */
  const [tecnicos, setTecnicos] = useState<Usuario[]>([]);
  const [filtroTecnico, setFiltroTecnico] = useState("");

  /** El TECNICO ve lo suyo; Admin y Operador supervisan a todo el equipo. */
  const esSupervisor = usuario?.rol === "ADMIN" || usuario?.rol === "OPERADOR_CABINA";

  useEffect(() => {
    const listas = new Set<string>();
    const marcar = (cual: string) => {
      listas.add(cual);
      if (listas.size >= 3) setCargando(false);
    };
    const cancelar = [
      // Paso 53: vista operativa — TODAS las órdenes abiertas (las suyas nunca se recortan) +
      // 3 meses de terminadas. En el teléfono del técnico esto también significa bajar MUCHO menos.
      subscribeMantenimientosOperativos((d) => {
        setMantenimientos(d);
        // El "ahora" para marcar lo vencido se fija AQUÍ, no en el render: leer Date.now() al
        // renderizar rompe la pureza (mismo patrón que horaCorte en Dashboard.tsx).
        setHoraCorte(Date.now());
        marcar("mantenimientos");
      }, console.error),
      subscribeVehiculos((d) => {
        setVehiculos(d);
        marcar("vehiculos");
      }, console.error),
      subscribeClientes((d) => {
        setClientes(d);
        marcar("clientes");
      }, console.error),
    ];
    return () => cancelar.forEach((c) => c());
  }, []);

  // La lista de técnicos solo le sirve al supervisor: no se pide para el técnico.
  useEffect(() => {
    if (!esSupervisor) return;
    void listarStaffActivo()
      .then((staff) => setTecnicos(staff.filter((u) => u.rol === "TECNICO")))
      .catch((e) => console.error("[KOTAN Fleet] No se pudo cargar la lista de técnicos.", e));
  }, [esSupervisor]);

  const tecnicosPorId = useMemo(() => new Map(tecnicos.map((t) => [t.uid, t])), [tecnicos]);
  const vehiculosPorId = useMemo(() => new Map(vehiculos.map((v) => [v.id, v])), [vehiculos]);
  const clientesPorId = useMemo(() => new Map(clientes.map((c) => [c.id, c])), [clientes]);

  /**
   * Qué órdenes entran. Un instalador NO debe ver el trabajo de otro: eso no cambia. La oficina
   * ve todas, o las de la persona que elija en el filtro.
   */
  const misOrdenes = useMemo(() => {
    if (!usuario) return [];
    return mantenimientos
      .filter((m) => {
        if (!esSupervisor) return m.tecnicoId === usuario.uid;
        return filtroTecnico ? m.tecnicoId === filtroTecnico : true;
      })
      .sort((a, b) => {
        const porEstatus = ORDEN_ESTATUS[a.estatus] - ORDEN_ESTATUS[b.estatus];
        if (porEstatus !== 0) return porEstatus;
        // Dentro del mismo estado, lo más viejo primero: es lo que lleva más tiempo esperando.
        return (a.fechaProgramada?.toMillis() ?? 0) - (b.fechaProgramada?.toMillis() ?? 0);
      });
  }, [mantenimientos, usuario, esSupervisor, filtroTecnico]);

  const porHacer = misOrdenes.filter((m) => m.estatus !== "COMPLETADO");
  const hechas = misOrdenes.filter((m) => m.estatus === "COMPLETADO");
  const porEnlazar = misOrdenes.filter((m) => !!m.enlaceGpsPendiente);

  return (
    <PageContainer
      title={esSupervisor ? "Trabajo de campo" : "Mi trabajo"}
      description={
        esSupervisor
          ? "Lo que están haciendo los instaladores, exactamente como ellos lo ven."
          : usuario
            ? `Hola, ${usuario.nombre.split(" ")[0]} — esto es lo que tienes asignado.`
            : "Tus órdenes asignadas."
      }
    >
      <BarraConexion className="mb-4" />

      {/* Filtro por persona: solo para la oficina. Al técnico le sobra — solo hay uno. */}
      {esSupervisor && tecnicos.length > 0 && (
        <div className="mb-4 max-w-xs" data-filtro-tecnico="">
          <SelectorBuscable
            id="filtro-tecnico"
            valor={filtroTecnico}
            opciones={tecnicos.map((t) => ({ valor: t.uid, etiqueta: t.nombre }))}
            opcionesFijas={[{ valor: "", etiqueta: "Todos los instaladores" }]}
            placeholder="Todos los instaladores"
            textoVacio="Ningún instalador coincide."
            onCambio={setFiltroTecnico}
          />
        </div>
      )}

      {/* El hueco que la tabla de Mantenimientos no puede mostrar: cerradas sin señal, con el
          equipo todavía sin enlazar. La orden dice COMPLETADO pero el GPS no figura instalado. */}
      {esSupervisor && porEnlazar.length > 0 && (
        <div className="mb-4 rounded-xl border border-warning/40 bg-warning/10 p-3.5 text-xs" data-por-enlazar="">
          <p className="font-semibold text-warning">
            {porEnlazar.length} {porEnlazar.length === 1 ? "orden cerrada sin señal" : "órdenes cerradas sin señal"}
          </p>
          <p className="mt-0.5 text-muted-foreground">
            El trabajo ya está guardado, pero el GPS todavía no queda enlazado al vehículo. Se aplica solo cuando el
            instalador recupere internet — no hay que hacer nada.
          </p>
        </div>
      )}

      {cargando ? (
        <CargandoBloque texto="Cargando tus órdenes…" />
      ) : misOrdenes.length === 0 ? (
        <div className="rounded-2xl border border-dashed p-8 text-center">
          <ClipboardList className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-3 text-sm font-semibold">
            {esSupervisor ? "No hay órdenes de campo" : "No tienes órdenes asignadas"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {esSupervisor
              ? filtroTecnico
                ? "Ese instalador no tiene órdenes. Prueba con «Todos los instaladores»."
                : "Cuando asignes una instalación o un servicio a un técnico, aparece aquí."
              : "Cuando la oficina te asigne una instalación o un servicio, aparece aquí — aunque no tengas señal en ese momento."}
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          <section className="space-y-2.5">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {esSupervisor ? "En curso" : "Por hacer"} ({porHacer.length})
            </h2>
            {porHacer.length === 0 ? (
              <p className="flex items-center gap-2 rounded-xl border border-emerald-600/25 bg-emerald-500/5 p-3.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                {esSupervisor ? "Nadie tiene pendientes ahora mismo." : "Ya no tienes pendientes. Buen trabajo."}
              </p>
            ) : (
              porHacer.map((orden) => (
                <TarjetaOrden
                  key={orden.id}
                  orden={orden}
                  vehiculo={vehiculosPorId.get(orden.vehiculoId)}
                  cliente={clientesPorId.get(vehiculosPorId.get(orden.vehiculoId)?.clienteId ?? "")}
                  tecnico={esSupervisor ? (tecnicosPorId.get(orden.tecnicoId ?? "")?.nombre ?? "Sin asignar") : undefined}
                  vencida={!!horaCorte && (orden.fechaProgramada?.toMillis() ?? Infinity) < horaCorte}
                  onAbrir={() => setOrdenAbierta(orden)}
                />
              ))
            )}
          </section>

          {hechas.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Terminadas ({hechas.length} en 3 meses)
              </h2>
              {hechas.slice(0, 5).map((orden) => (
                <TarjetaOrden
                  key={orden.id}
                  orden={orden}
                  vehiculo={vehiculosPorId.get(orden.vehiculoId)}
                  cliente={clientesPorId.get(vehiculosPorId.get(orden.vehiculoId)?.clienteId ?? "")}
                  tecnico={esSupervisor ? (tecnicosPorId.get(orden.tecnicoId ?? "")?.nombre ?? "Sin asignar") : undefined}
                  vencida={!!horaCorte && (orden.fechaProgramada?.toMillis() ?? Infinity) < horaCorte}
                  onAbrir={() => setOrdenAbierta(orden)}
                />
              ))}
            </section>
          )}
        </div>
      )}

      {ordenAbierta && (
        <InstalacionDialog
          open
          onOpenChange={(abierto) => !abierto && setOrdenAbierta(null)}
          orden={ordenAbierta}
          vehiculo={vehiculosPorId.get(ordenAbierta.vehiculoId) ?? null}
          cliente={clientesPorId.get(vehiculosPorId.get(ordenAbierta.vehiculoId)?.clienteId ?? "") ?? null}
        />
      )}
    </PageContainer>
  );
}

function TarjetaOrden({
  orden,
  vehiculo,
  cliente,
  tecnico,
  vencida,
  onAbrir,
}: {
  orden: Mantenimiento;
  vehiculo?: Vehiculo;
  cliente?: Cliente;
  /** Solo llega en la vista de oficina: al técnico no le sirve leer su propio nombre. */
  tecnico?: string;
  /**
   * La fecha programada ya pasó y la orden sigue abierta (paso 54).
   *
   * POR QUÉ EXISTE: el Dashboard sí marcaba «Vencido», pero esta pantalla —la del técnico, que es
   * QUIEN TIENE QUE IR— pintaba «Programada: 15 abr 2026» exactamente igual que una de hoy. Con
   * seis órdenes en la lista, la de hace cinco meses no se distinguía de la de esta mañana.
   */
  vencida?: boolean;
  onAbrir: () => void;
}) {
  const terminada = orden.estatus === "COMPLETADO";
  return (
    <div
      data-orden={orden.id}
      className={cn(
        "rounded-2xl border bg-card p-4 shadow-sm",
        orden.estatus === "EN_PROCESO" && "border-primary/40 bg-primary/5",
        vencida && !terminada && "border-warning/50 bg-warning/5",
        terminada && "opacity-75",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          {/* Las placas primero y grandes: es con lo que el instalador identifica la unidad al
              llegar, no con el nombre del servicio. */}
          <p className="font-mono text-lg font-bold leading-tight">{vehiculo?.placas ?? "Sin vehículo"}</p>
          <p className="truncate text-xs text-muted-foreground">
            {vehiculo ? `${vehiculo.marca} ${vehiculo.modelo} ${vehiculo.anio}` : "—"}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <Badge variant={terminada ? "success" : orden.estatus === "EN_PROCESO" ? "default" : "outline"} className="shrink-0">
            {terminada ? "Terminada" : orden.estatus === "EN_PROCESO" ? "En proceso" : "Pendiente"}
          </Badge>
          {vencida && !terminada && (
            <Badge variant="warning" className="shrink-0" data-vencida="">
              Vencida
            </Badge>
          )}
        </div>
      </div>

      <div className="mt-3 space-y-1.5 text-xs">
        <p className="flex items-center gap-2">
          <Wrench className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className="font-medium">{TIPO_SERVICIO_MANTENIMIENTO_LABELS[orden.tipoServicio]}</span>
        </p>
        {cliente && (
          <p className="flex items-center gap-2 text-muted-foreground">
            <Radio className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{cliente.nombreCompleto}</span>
          </p>
        )}
        {cliente?.direccion && (
          <p className="flex items-start gap-2 text-muted-foreground">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="line-clamp-2">{cliente.direccion}</span>
          </p>
        )}
        {orden.fechaProgramada && (
          <p className={cn("flex items-center gap-2", vencida && !terminada ? "font-medium text-warning" : "text-muted-foreground")}>
            <CalendarClock className="h-3.5 w-3.5 shrink-0" />
            <span>Programada: {formatFecha(orden.fechaProgramada)}</span>
          </p>
        )}
        {tecnico && (
          <p className="flex items-center gap-2 text-muted-foreground" data-tecnico-tarjeta="">
            <UserRound className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{tecnico}</span>
          </p>
        )}
      </div>

      {orden.enlaceGpsPendiente && (
        <p className="mt-2.5 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-2 text-[11px] text-warning">
          <CloudOff className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>Se cerró sin señal — el GPS se enlaza al vehículo cuando el instalador recupere internet.</span>
        </p>
      )}

      {/* El verbo cambia según quién mira: el instalador EJECUTA («Empezar»), la oficina REVISA.
          Decirle «Empezar» al jefe sería invitarlo a hacer un trabajo que no le toca. */}
      <Button
        onClick={onAbrir}
        variant={terminada || tecnico ? "outline" : "default"}
        className="mt-3.5 h-11 w-full rounded-xl text-sm font-semibold"
      >
        {tecnico
          ? terminada
            ? "Ver lo que entregó"
            : "Revisar la orden"
          : terminada
            ? "Ver lo que entregué"
            : orden.estatus === "EN_PROCESO"
              ? "Continuar"
              : "Empezar"}
      </Button>
    </div>
  );
}
