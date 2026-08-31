import { AlertCircle } from "lucide-react";

/**
 * El mensaje de error de un campo, asociado a él de verdad.
 *
 * Antes los errores se pintaban como un párrafo suelto sin `id`, y el input no recibía
 * `aria-invalid` ni `aria-describedby`: para un lector de pantalla el campo estaba "bien" y el
 * mensaje era texto huérfano en la página. Además el aviso general decía «Revisa los campos
 * marcados en rojo», que le pide a la persona distinguir por color y nada más.
 *
 * Va siempre junto a `propsInvalido(campo, mensaje)` sobre el input o el SelectTrigger.
 */
export function CampoError({ campo, mensaje }: { campo: string; mensaje?: string }) {
  if (!mensaje) return null;
  return (
    <p id={`${campo}-error`} role="alert" className="flex items-center gap-1 text-[11px] font-medium text-destructive">
      <AlertCircle className="h-3 w-3 shrink-0" />
      <span>{mensaje}</span>
    </p>
  );
}

/** Props que conectan el control con su mensaje. El `id` debe coincidir con el nombre del campo. */
export function propsInvalido(campo: string, mensaje?: string) {
  return mensaje ? ({ "aria-invalid": true, "aria-describedby": `${campo}-error` } as const) : {};
}
