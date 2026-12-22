/** Más que esto entre dos teclas ya no es la misma lectura. Una pistola Bluetooth lenta ronda los 100 ms. */
const PAUSA_MS = 300;

/**
 * Tira ENTERAS las lecturas que llegan mientras el formulario está guardando.
 *
 * La pistola escribe tecla por tecla. Si el guardado termina a media lectura, la primera mitad ya se
 * perdió y la segunda cae en el campo recién vaciado: el final de un IMEI, que por su largo pasa por
 * bueno y se registra como un equipo que no existe. Por eso, perdida la primera tecla, se descarta
 * hasta el Enter que cierra la lectura (o hasta una pausa, si la pistola no manda Enter).
 */
export function crearFiltroDeLecturas() {
  let descartando = false;
  let ultima = 0;
  let perdida = false;

  return {
    /** ¿Hay que ignorar esta tecla? `t` es el momento en que se oprimió, en milisegundos. */
    ignorar(tecla: string, t: number, guardando: boolean): boolean {
      // «Unidentified» es lo que manda el teclado en pantalla de Android.
      const escribe = tecla.length === 1 || tecla === "Unidentified";
      if (!escribe && tecla !== "Enter") return false;
      if (guardando && escribe) {
        descartando = true;
        perdida = true;
      } else if (descartando && t - ultima > PAUSA_MS) {
        descartando = false;
      }
      const ignorada = guardando || descartando;
      if (tecla === "Enter") descartando = false;
      ultima = t;
      return ignorada;
    },
    /** ¿Se perdió alguna lectura desde la última vez que se preguntó? */
    huboPerdida(): boolean {
      const hubo = perdida;
      perdida = false;
      return hubo;
    },
  };
}

/** Un IMEI que cayó dentro de otro campo («TK303G862907…»): devuelve el campo sin él, o `null` si no hay. */
export function quitarImeiColado(texto: string): string | null {
  return /\d{14,}/.test(texto) ? texto.replace(/\d{14,}/g, "").trim() : null;
}
