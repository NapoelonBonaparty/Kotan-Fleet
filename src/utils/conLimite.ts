/** La red no contestó a tiempo. NO significa que haya fallado: puede llegar después. */
export class SinRespuesta extends Error {
  constructor() {
    super("No hubo respuesta a tiempo.");
    this.name = "SinRespuesta";
  }
}

/**
 * Espera una promesa hasta cierto tiempo. Sin señal, una escritura de Firestore ni termina ni falla
 * —se queda en la cola del aparato—, y un formulario que solo la espera se queda girando para siempre.
 */
export function conLimite<T>(promesa: Promise<T>, ms: number): Promise<T> {
  let reloj: ReturnType<typeof setTimeout>;
  const limite = new Promise<never>((_, rechazar) => {
    reloj = setTimeout(() => rechazar(new SinRespuesta()), ms);
  });
  return Promise.race([promesa, limite]).finally(() => clearTimeout(reloj));
}
