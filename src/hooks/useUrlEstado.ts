import { useCallback, useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

/**
 * Guardar en la URL lo que define "dónde estoy": qué expediente está abierto y con qué filtros se
 * está viendo la lista.
 *
 * POR QUÉ (fase 5 del overhaul): todo el detalle de KOTAN Fleet vive en modales que son estado de
 * React y nunca tocan el historial. De ahí salían casi todos los problemas de navegación:
 *
 *   - Con un expediente abierto, el botón «atrás» del navegador —y el botón físico de retroceso en
 *     Android, que es el gesto universal de "cerrar esto"— **abandonaban el módulo entero** en vez
 *     de cerrar el modal.
 *   - La dirección de un expediente no se podía copiar, ni mandar por WhatsApp, ni recargar.
 *   - Los filtros y la búsqueda se perdían al ir y volver.
 *
 * DECISIÓN DE DISEÑO, deliberada: NO se convirtieron los expedientes en rutas propias
 * (`/clientes/:id`). Eso obligaría a rehacer las páginas y la carga de datos de los diálogos, con
 * riesgo real de regresión, para llegar al mismo lugar. Sincronizarlos con un parámetro de búsqueda
 * (`/clientes?expediente=<id>`) da exactamente lo mismo —URL compartible, recargable y botón atrás
 * que cierra el modal— sin tocar ni un diálogo.
 *
 * REGLA DE HISTORIAL, y es la que hace que todo se sienta bien:
 *   - abrir un expediente **empuja** una entrada → «atrás» lo cierra;
 *   - cambiar un filtro **reemplaza** → no llena el historial de basura, así que «atrás» desde la
 *     lista filtrada sale del módulo, no deshace veinte teclas de búsqueda.
 */

/** Expediente abierto, tomado de `?expediente=<id>` y resuelto contra la lista viva. */
export function useExpedienteEnUrl<T extends { id: string }>(items: T[], clave = "expediente") {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const id = params.get(clave);
  /** Si fuimos nosotros quienes empujamos la entrada, cerrar puede ser un `atrás` de verdad. */
  const loEmpujamos = useRef(false);

  useEffect(() => {
    if (!id) loEmpujamos.current = false;
  }, [id]);

  /**
   * BENEFICIO EXTRA de resolver contra la lista viva en vez de guardar el objeto en estado: el
   * expediente deja de ser una foto congelada. Antes, si alguien corregía el teléfono con el
   * expediente abierto, el encabezado seguía mostrando lo viejo mientras las pestañas de abajo sí
   * se actualizaban — y el formulario de edición recibía ese mismo objeto viejo, así que «Guardar»
   * reescribía con datos rancios.
   */
  const seleccionado = id ? (items.find((x) => x.id === id) ?? null) : null;

  const abrir = useCallback(
    (item: Pick<T, "id">) => {
      const siguiente = new URLSearchParams(window.location.search);
      siguiente.set(clave, item.id);
      loEmpujamos.current = true;
      setParams(siguiente); // push: «atrás» cierra el expediente
    },
    [clave, setParams],
  );

  const cerrar = useCallback(() => {
    // Si la entrada la empujamos nosotros, retroceder deja el historial limpio y hace que cerrar
    // con la ✕ y cerrar con «atrás» se comporten igual. Si la persona llegó con el enlace pegado,
    // retroceder la sacaría de la app: ahí solo se quita el parámetro.
    if (loEmpujamos.current) {
      loEmpujamos.current = false;
      navigate(-1);
      return;
    }
    const siguiente = new URLSearchParams(window.location.search);
    siguiente.delete(clave);
    setParams(siguiente, { replace: true });
  }, [clave, navigate, setParams]);

  return { id, seleccionado, abrir, cerrar };
}

/**
 * Un filtro (o la búsqueda, o la pestaña activa) guardado en la URL. Siempre con `replace`: cambiar
 * un filtro no es "navegar a otro lado", y llenar el historial de estados intermedios rompería el
 * botón atrás.
 */
export function useFiltroEnUrl<T extends string>(clave: string, porDefecto: T) {
  const [params, setParams] = useSearchParams();
  const valor = (params.get(clave) as T | null) ?? porDefecto;

  const setValor = useCallback(
    (siguienteValor: T) => {
      const siguiente = new URLSearchParams(window.location.search);
      if (siguienteValor === porDefecto || !siguienteValor) siguiente.delete(clave);
      else siguiente.set(clave, siguienteValor);
      // Al cambiar un filtro se cierra cualquier expediente abierto: la fila que se estaba viendo
      // podría ya no estar en la lista, y quedaría un modal huérfano encima de otros resultados.
      siguiente.delete("expediente");
      setParams(siguiente, { replace: true });
    },
    [clave, porDefecto, setParams],
  );

  return [valor, setValor] as const;
}
