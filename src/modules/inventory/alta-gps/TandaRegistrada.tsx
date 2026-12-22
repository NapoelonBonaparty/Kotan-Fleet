import { CheckCircle2, CloudUpload } from "lucide-react";

export interface EquipoDeTanda {
  imei: string;
  /** Se guardó en este aparato, pero el servidor todavía no lo confirma. */
  porSubir: boolean;
}

/** Lo que ya se guardó sin cerrar la ventana, para no perder la cuenta frente a la caja de equipos. */
export function TandaRegistrada({ equipos }: { equipos: EquipoDeTanda[] }) {
  if (equipos.length === 0) return null;
  return (
    <div role="status" data-tanda={equipos.length} className="space-y-1.5 rounded-xl border bg-muted/30 px-3.5 py-3">
      <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-primary">
        <CheckCircle2 className="h-4 w-4" />
        Registrados en esta tanda: {equipos.length}
      </p>
      <ul className="max-h-16 space-y-0.5 overflow-y-auto font-mono text-xs font-semibold">
        {equipos.map((e) => (
          <li key={e.imei} className="flex flex-wrap items-center gap-x-2">
            {e.imei}
            {e.porSubir && (
              <span className="inline-flex items-center gap-1 font-sans font-medium text-amber-700 dark:text-amber-400">
                <CloudUpload className="h-3.5 w-3.5" />
                guardado aquí, falta que suba
              </span>
            )}
          </li>
        ))}
      </ul>
      <p className="text-[11px] text-muted-foreground">La marca y el modelo se quedan iguales para el siguiente; solo escanea.</p>
    </div>
  );
}
