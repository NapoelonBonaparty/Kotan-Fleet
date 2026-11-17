import { useEffect, useState } from "react";
import { FlaskConical, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  borrarDatosPrueba,
  contarDatosPrueba,
  DatosPruebaYaExistenError,
  sembrarDatosPrueba,
} from "@/services/datosPruebaService";
import { mensajeErrorFirestore } from "@/utils/erroresFirestore";

/**
 * Sembrar y borrar datos de prueba (paso 51).
 *
 * DÓNDE VIVE Y POR QUÉ: en Usuarios, que ya es una pantalla exclusiva de ADMIN. Poner un botón que
 * escribe decenas de documentos en una pantalla de uso diario es pedir que alguien lo toque sin
 * querer; aquí hay que ir a buscarlo.
 *
 * LA SEGURIDAD ESTÁ EN EL DATO, NO EN ESTE BOTÓN: todo lo sembrado lleva `esPrueba: true` y el
 * borrado solo pide documentos con esa marca. Un registro real no la tiene, así que no puede caer
 * en el borrado ni por accidente. Ver `datosPruebaService` para el detalle.
 */
export function DatosPruebaPanel() {
  const [cuantos, setCuantos] = useState<number | null>(null);
  const [trabajando, setTrabajando] = useState<"sembrando" | "borrando" | null>(null);
  const [confirmando, setConfirmando] = useState(false);

  async function refrescarConteo() {
    try {
      setCuantos(await contarDatosPrueba());
    } catch (error) {
      console.error(error);
      setCuantos(null);
    }
  }

  useEffect(() => {
    void refrescarConteo();
  }, []);

  async function sembrar() {
    setTrabajando("sembrando");
    try {
      const r = await sembrarDatosPrueba();
      toast.success(`Sembrados: ${r.clientes} clientes, ${r.vehiculos} vehículos y ${r.gps} GPS.`);
      await refrescarConteo();
    } catch (error) {
      if (error instanceof DatosPruebaYaExistenError) {
        toast.error(error.message);
        await refrescarConteo();
        return;
      }
      console.error(error);
      toast.error(mensajeErrorFirestore(error, "sembrar los datos de prueba"));
    } finally {
      setTrabajando(null);
    }
  }

  async function borrar() {
    setConfirmando(false);
    setTrabajando("borrando");
    try {
      const r = await borrarDatosPrueba();
      toast.success(`Borrados: ${r.clientes} clientes, ${r.vehiculos} vehículos y ${r.gps} GPS de prueba.`);
      await refrescarConteo();
    } catch (error) {
      console.error(error);
      toast.error(mensajeErrorFirestore(error, "borrar los datos de prueba"));
    } finally {
      setTrabajando(null);
    }
  }

  return (
    <Card className="mt-6 border-dashed" data-panel-pruebas="">
      <CardContent className="space-y-3 pt-5">
        <div className="flex items-start gap-3">
          <FlaskConical className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Datos de prueba</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Llena la app con clientes, vehículos y GPS de mentiras para probarla — con direcciones reales de Comitán, así
              que también se ven en el mapa. Todos quedan marcados y se borran de un jalón.{" "}
              <span className="font-medium text-foreground">Nunca toca datos reales.</span>
            </p>
            {cuantos !== null && (
              <p className="mt-1.5 text-xs font-medium" data-conteo-pruebas="">
                {cuantos === 0
                  ? "Ahora mismo no hay datos de prueba."
                  : `Hay ${cuantos} registros de prueba en la base. Para volver a sembrar, bórralos primero.`}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {/* Solo se puede sembrar con la base sin datos de prueba (cuantos === 0). Si el conteo no
              cargó (null) también se bloquea: sin saber cuántos hay, sembrar podría duplicarlos. */}
          <Button
            onClick={() => void sembrar()}
            disabled={trabajando !== null || cuantos !== 0}
            title={cuantos !== 0 ? "Borra primero los datos de prueba para volver a sembrar" : undefined}
            className="h-10 gap-2 rounded-xl text-xs font-semibold"
          >
            {trabajando === "sembrando" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FlaskConical className="h-4 w-4" />}
            Sembrar datos de prueba
          </Button>
          <Button
            variant="outline"
            onClick={() => setConfirmando(true)}
            disabled={trabajando !== null || cuantos === 0}
            className="h-10 gap-2 rounded-xl text-xs font-semibold"
          >
            {trabajando === "borrando" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
            Borrar los de prueba
          </Button>
        </div>
      </CardContent>

      <ConfirmDialog
        open={confirmando}
        onOpenChange={setConfirmando}
        titulo="¿Borrar los datos de prueba?"
        descripcion={`Se borrarán los ${cuantos ?? 0} registros marcados como prueba (clientes, vehículos y GPS). Los datos reales no se tocan: el borrado solo pide los que llevan la marca de prueba.`}
        textoConfirmar="Sí, borrarlos"
        peligro
        cargando={trabajando === "borrando"}
        onConfirmar={() => void borrar()}
      />
    </Card>
  );
}
