import { ConfirmDialog } from "@/components/common/ConfirmDialog";

/**
 * El aviso de "vas a perder lo que escribiste", con el mismo texto en todos los formularios.
 * Se separa del ConfirmDialog genérico justo para eso: que la redacción no vaya divergiendo diálogo
 * por diálogo, que es como empezaron las cinco copias del diálogo de borrado.
 */
export function ConfirmarDescarte({
  open,
  onOpenChange,
  onDescartar,
  que = "lo que capturaste",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDescartar: () => void;
  /** Qué se pierde, para el caso en que no sea un formulario común. */
  que?: string;
}) {
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      peligro
      titulo="Salir sin guardar"
      descripcion={<>Hay cambios que todavía no se han guardado.</>}
      aviso={`Si sales ahora se pierde ${que}. Nada se guarda a medias.`}
      textoConfirmar="Salir y descartar"
      textoCancelar="Seguir editando"
      onConfirmar={onDescartar}
    />
  );
}
