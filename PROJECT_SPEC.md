# KOTAN Fleet — Especificación del Proyecto

> Este archivo es la fuente de verdad del proyecto: contexto de negocio, arquitectura,
> modelo de datos y plan de trabajo. Consérvalo actualizado — es el documento que debe
> acompañar a cualquier asistente (o desarrollador) que retome el desarrollo.

## 1. Contexto del proyecto (KOTAN Seguridad Digital)

- **Empresa:** KOTAN Seguridad Digital (Comitán de Domínguez, Chiapas).
- **Volumen:** administración de más de 1,500 unidades vehiculares y dispositivos de telemetría GPS.
- **Problema actual:** control manual en hojas de cálculo (Excel), lo que genera duplicidad de IMEIs,
  falta de trazabilidad en traspasos de GPS entre vehículos, descontrol en el stock físico y demoras
  en reportes.
- **Objetivo:** centralizar en tiempo real el registro de clientes, vehículos, stock físico de GPS
  (con soporte para escáner), asignaciones, mantenimientos y reportes operativos.

## 2. Transición de tecnologías (documento original vs. arquitectura seleccionada)

| Componente | Documento original | Arquitectura seleccionada | Ventajas para KOTAN |
|---|---|---|---|
| Frontend | Blade / HTML / Bootstrap | React (Vite + Tailwind CSS + Lucide Icons + shadcn/ui) | Interfaz SPA ultra rápida, reactiva y fluida para mesas de control y operaciones. |
| Backend / DB | PHP + Laravel + MySQL | Firebase (Firestore + Firebase Auth + Storage + Cloud Functions) | Base de datos NoSQL reactiva en tiempo real (ideal para ver estados de flotas y stock al instante sin recargar). |
| Autenticación | Laravel Auth Sessions | Firebase Authentication (RBAC vía documento de rol en Firestore) | Roles: SuperAdmin, Operativo / Atención, Técnico Instalador. |
| Captura de GPS | Formulario manual | Módulo de escaneo rápido (pistola USB/BT + cámara web) | Registro masivo de IMEIs en segundos sin errores tipográficos. |

## 3. Modelo de datos (Cloud Firestore)

```mermaid
erDiagram
    CLIENTES ||--o{ VEHICULOS : posee
    VEHICULOS |o--o| DISPOSITIVOS_GPS : "gps instalado"
    DISPOSITIVOS_GPS ||--o{ HISTORIAL_GPS_TRASPASOS : historial
    VEHICULOS ||--o{ MANTENIMIENTOS : genera
    USUARIOS ||--o{ MANTENIMIENTOS : atiende
    USUARIOS ||--o{ HISTORIAL_GPS_TRASPASOS : registra

    CLIENTES {
        string id
        string nombreCompleto
        string tipoCliente
        string estatus
    }
    VEHICULOS {
        string id
        string placas
        string clienteId
        string gpsId
        string estatus
    }
    DISPOSITIVOS_GPS {
        string id
        string imei
        string estatus
        string vehiculoId
    }
    HISTORIAL_GPS_TRASPASOS {
        string id
        string gpsId
        string tipoEvento
    }
    MANTENIMIENTOS {
        string id
        string vehiculoId
        string tipoServicio
        string estatus
    }
    USUARIOS {
        string uid
        string nombre
        string rol
    }
```

### Colecciones principales

**clientes**
`id, nombreCompleto, empresaRazonSocial, rfc, telefono, correo, direccion, tipoCliente (Particular / Flotillero / Empresarial), estatus (Activo / Inactivo), fechaCreacion, lat, lng (geocodificados desde direccion, ver 9.1), geocodeFallido (true si la geocodificación no pudo resolverse)`

> Subcolección `clientes/{id}/evidencias`: fotos del cliente (INE, vehículo, otras), guardadas
> directamente en Firestore como data URL comprimida — no usa Storage. Ver sección 9.3.

**vehiculos**
`id, placas (único), numeroEconomico, marca, modelo, anio, color, numeroSerieVin, tipoVehiculo (Taxi, Particular, Camion, Moto, Otro), clienteId, gpsId (referencia al GPS activo), estatus (Activo, Inactivo, En Taller), kilometrajeActual`

> `marca`/`modelo` se siguen guardando como texto libre, pero en la UI se capturan con un
> selector en cascada contra un catálogo (`src/data/vehiculosCatalogo.ts`) con opción "Otra/Otro"
> para lo no listado — ver sección 9.4. Subcolección `vehiculos/{id}/evidencias`: foto de la
> placa (con lectura automática por OCR) y fotos del vehículo, mismo mecanismo que en clientes.
> Ver sección 9.3 y 9.4.

**dispositivos_gps**
`id, imei (único, indexado), numeroSerie, marcaModelo (Coban, Teltonika, Sinotrack, Concox…), simCardNumero, simCarrier (Telcel, AT&T…), simIccid, estatus (EN_STOCK, INSTALADO, EN_REPARACION, BAJA_DEFECTUOSO, EXTRAVIADO), vehiculoId (null si está en stock), tecnicoResponsableId, fechaIngreso, fechaInstalacion`

**historial_gps_traspasos**
`id, gpsId, imei, tipoEvento (ALTA_INVENTARIO, INSTALACION, CAMBIO_GPS_DESMONTE, TRASPASO_VEHICULO, BAJA), vehiculoAnteriorId, vehiculoNuevoId, tecnicoId, motivo, fechaEvento`

**mantenimientos**
`id, vehiculoId, tipoServicio (INSTALACION_NUEVA, REVISION_PREVENTIVA, CAMBIO_GPS, FALLA_CABLEADO_CORTE, DESMONTE), gpsAnteriorId, gpsNuevoId, tecnicoId, observaciones, estatus (PENDIENTE, EN_PROCESO, COMPLETADO), fechaProgramada, fechaRealizada`

> Subcolección `mantenimientos/{id}/evidencias`: fotos de la reparación/instalación — reusar
> `evidenciaService.ts` tal cual (ya es genérico por `parentCollection`/`parentId`), igual que en
> Clientes. No usar Storage — ver sección 9.3.

**usuarios**
`uid, nombre, correo, rol (ADMIN, OPERADOR_CABINA, TECNICO), activo, ultimoLogin`

> Nota de implementación: los nombres de colección se mantuvieron en snake_case (tal cual el
> documento original) porque son literales de Firestore; los campos se escribieron en camelCase
> por ser la convención estándar en TypeScript/React. Ambos están centralizados en
> `src/lib/collections.ts` y `src/types/`.

## 4. Escáner de pistola (Barcode/QR/IMEI)

Las pistolas de códigos de barras (USB o Bluetooth) funcionan bajo el protocolo HID (Human
Interface Device): emulan la pulsación de un teclado a velocidad ultra rápida terminando con Enter.

- **Input con autofoco** (`QuickScanBar`): campo de texto siempre enfocado; la pistola "escribe" el
  código y presiona Enter. También sirve como respaldo de captura manual. Implementado en
  `src/components/scanner/QuickScanBar.tsx`, usado en el módulo de Inventario.
- **Listener global** (`useBarcodeScanner`): detecta ráfagas de caracteres (menos de ~40ms entre
  teclas) en cualquier parte de la página, sin necesidad de que un campo tenga foco. Pensado para
  flujos como "escanear un GPS para vincularlo" sin tener que dar clic primero. Implementado en
  `src/hooks/useBarcodeScanner.ts` (listo para usarse en el módulo de Vehículos).
- **Respaldo con cámara móvil:** ✅ **hecho** (§9.25) — `CamaraEscaner` lee QR y códigos de barras
  con la cámara del teléfono, en la recepción de inventario y en el alta de un GPS suelto.

## 5. Reglas de calidad y UX

1. Feedback inmediato en escaneo: beep audible (positivo/negativo, ver `src/utils/beep.ts`) y estatus
   visual inmediato (verde/rojo/ámbar) por cada lectura.
2. Validaciones estrictas: ningún IMEI ni placa puede duplicarse (`src/utils/validators.ts` +
   verificación contra Firestore).
3. Diseño mobile-first y responsivo: sidebar colapsable en móvil (`Sheet`), mismo flujo para técnicos
   en campo que para operadores de escritorio.
4. Seguridad Firestore: `firestore.rules` con RBAC por rol (ver sección 6).

## 6. Stack técnico

- **Frontend:** React 19 (SPA con Vite 8), TypeScript, Tailwind CSS v3, Lucide React, componentes
  estilo shadcn/ui sobre primitivos Radix, React Router v7.
- **Backend as a Service:** Firebase SDK v12 (modular) — Authentication (Email/Password + rol en
  Firestore), Cloud Firestore (también guarda las evidencias fotográficas, como data URL
  comprimida — no se usa Storage, ver 9.3), Hosting.
- **Escaneo y exportación:** `html5-qrcode` (cámara), hook propio `useBarcodeScanner` + componente
  `QuickScanBar` (pistola HID), `jspdf` + `jspdf-autotable` y `xlsx` para reportes, `date-fns` para
  fechas en español.
- **Google Maps Platform / Cloud Vision:** API key de GCP en `VITE_GOOGLE_MAPS_API_KEY` (Cloud
  Vision, Geocoding, Maps JavaScript, Places, Places (New)). En uso: Maps JS + Geocoding para el
  mapa de flota (9.1), Cloud Vision (TEXT_DETECTION) para leer placas desde una foto (9.4).
- **NHTSA vPIC:** API pública y gratuita (sin key) del gobierno de EE. UU. para decodificar VIN
  (marca/modelo/año) — ver 9.4. Fuente estadounidense, así que es mejor esfuerzo para vehículos
  del mercado mexicano, nunca una fuente de verdad.

## 7. Roles (RBAC)

- **ADMIN (SuperAdmin):** acceso total, gestión de usuarios del sistema, configuración global y
  auditoría.
- **OPERADOR_CABINA (Operador de cabina / atención a clientes):** gestión de clientes, vehículos,
  consulta de stock y generación de reportes.
- **TECNICO (Técnico instalador):** mantenimientos asignados, escaneo rápido de GPS para
  instalaciones/cambios y captura de evidencias fotográficas.

## 8. Estructura de carpetas

```
src/
├── assets/            # Logos de KOTAN, etc.
├── components/
│   ├── ui/             # Primitivos estilo shadcn (Button, Input, Card, Table, Sheet…)
│   ├── scanner/         # QuickScanBar
│   └── layout/          # Sidebar, Navbar, AppLayout, PageContainer, ComingSoon, ProtectedRoute
├── context/            # AuthContext (Auth + perfil de Firestore en tiempo real)
├── hooks/              # useBarcodeScanner (útiles pendientes: useFirestoreQuery, usePagination)
├── lib/                # firebase.ts, collections.ts, utils.ts (cn helper)
├── modules/            # auth, dashboard, clients, vehicles, inventory, maintenance, reports
├── services/            # Capa de datos Firestore (gpsService.ts — patrón para los siguientes)
├── types/              # Interfaces TypeScript del modelo de datos
└── utils/              # validators.ts, beep.ts
```

## 9. Plan de pasos

| Paso | Descripción | Estado |
|---|---|---|
| 1 | Inicializar Vite + React + TS + Tailwind, instalar dependencias | ✅ Hecho |
| 2 | Crear proyecto en Firebase Console, habilitar Auth + Firestore, `.env` real | ✅ Hecho — proyecto `kotan-seguridad` conectado, `.env` con credenciales reales, documento `usuarios/{uid}` del primer ADMIN (proland@gmail.com) creado en Firestore y `firestore.rules` publicado. Pendiente: `storage.rules` no se pudo publicar porque Storage ahora exige plan Blaze (pago por uso) — no bloquea nada todavía, ver sección 9.1 |
| 3 | AuthContext, pantalla de Login, layout con sidebar responsiva | ✅ Hecho |
| 4 | Módulo de dispositivos GPS y escáner (hook + recepción masiva de inventario) | ✅ Hecho — alta por escáner, edición (`GpsFormDialog`), cambio de estatus incluidos reparación / baja / extraviado (`GpsStatusDialog`), bitácora por equipo (`GpsHistoryDialog`) y borrado con guarda de «no si está instalado». **Sigue pendiente una sola cosa:** escanear con la cámara del celular (ver §9.24) |
| 5 | Módulos de Clientes y Vehículos (CRUD + vínculo con GPS escaneado) | ✅ Hecho — CRUD completo de ambos, con asignar/quitar GPS (`gpsService.ts`: instalarGpsEnVehiculo, desinstalarGpsDeVehiculo, traspasarGpsAVehiculo, transaccional) |
| 5.1 | Mapa de flota (extra, no estaba en el plan original) | ✅ Hecho — `/mapa`, geocodifica la dirección de cada cliente con vehículos (Geocoding API) y la ubica en Google Maps JS. No es rastreo en tiempo real, ver sección 9.1 |
| 5.2 | Evidencias fotográficas (INE + fotos) en Clientes (extra, no estaba en el plan original) | ✅ Hecho — se agregan justo después de crear el cliente; se comprimen en el navegador y se guardan como data URL en Firestore (no usa Storage). Ver sección 9.3 |
| 5.3 | Vehículos: catálogo marca/modelo, foto+OCR de placa, autocompletar por VIN, evidencias (extra, no estaba en el plan original) | ✅ Hecho — ver sección 9.4 |
| 6 | Módulo de Mantenimientos y traspasos (swap de GPS) | ✅ Hecho — ver sección 9.5 |
| 7 | Dashboard con datos reales y exportación de reportes (PDF/Excel) | ✅ Hecho — ver sección 9.6 |
| 8 | Módulo de Usuarios completo: alta de cuentas y permisos por módulo por persona | ✅ Hecho — ver sección 9.7 |
| 9 | Módulo de Finanzas completo: registro de pagos ligados a cliente/vehículo, atrasos y estado de cuenta | ✅ Hecho — ver sección 9.8 |
| 10 | Corrección de bug de guardado (Firestore + campos vacíos) y escaneo de INE con autocompletado en Clientes | ✅ Hecho — ver sección 9.9 |
| 11 | Expediente del cliente (vista de detalle de solo lectura) + lightbox para ampliar evidencias (incluida la foto completa de la INE) | ✅ Hecho — ver sección 9.10 |
| 12 | Auditoría UX del módulo de Clientes, estilo Apple: alta de cliente (formulario) y expediente (vista de detalle) | ✅ Hecho — ver sección 9.11. **Nota:** entre el paso 11 y este paso, otra herramienta hizo desarrollo en paralelo sobre este mismo repo (ver 9.11) — las secciones 9.1 a 9.10 describen el código como estaba *antes* de eso, así que algunos archivos que mencionan (sobre todo `ClientDetailDialog.tsx`) ya no coinciden al pie de la letra con lo que hay hoy. |
| 13 | Rediseño de `Login.tsx` inspirado en la marca real de KOTAN (GPS/seguridad vehicular) | ✅ Hecho — ver sección 9.12 |
| 14 | Modo oscuro (modo noche) para toda la app, con toggle persistente | ✅ Hecho — ver sección 9.13 |
| 15 | **Overhaul FASE 1 — Fundaciones:** claves fuera del código, caché persistente, `strict`, reglas de Firestore endurecidas y **publicadas** | ✅ Hecho — ver sección 9.14 |
| 16 | **Overhaul FASE 2 — Modelo de datos:** fotos fuera de los documentos que listan, miniaturas reales, presupuesto de compresión corregido, exenciones de índice, y **bucket de Storage cerrado** (estaba abierto a internet) | ✅ Hecho y **publicado** — ver sección 9.15 |
| 17 | **Overhaul FASE 3 — Bugs funcionales:** filtro de tipo de vehículo, `catch` que mentía y carrera del escáner, validación de pagos, topes de fecha, rótulos que contaban mal, enums crudos, cambio de GPS atómico y contadores de carga | ✅ Hecho — ver sección 9.16 |
| 18 | **Overhaul FASE 4 — Red de seguridad:** guarda de cambios sin guardar en 8 diálogos, confirmación en las acciones que destruyen trabajo o mueven un equipo físico, y aviso de cliente duplicado | ✅ Hecho — ver sección 9.17 |
| 19 | **Overhaul FASE 5 — Navegación y contexto:** expedientes en la URL (compartibles, recargables, y el botón atrás los cierra), botón «Editar cliente» reparado, filtros y pestañas que sobreviven, «Ver en mapa» que lleva al cliente | ✅ Hecho — ver sección 9.18 |
| 20 | **Overhaul FASE 6 — El expediente como centro:** adeudo y períodos vencidos en el expediente, estado de carga, pestaña que ya no se queda pegada, filas de vehículos clicables, y búsqueda que ignora acentos y encuentra el teléfono como se muestra | ✅ Hecho — ver sección 9.19 |
| 21 | **Overhaul FASE 7 — Formularios:** errores por campo (todos a la vez, no el primero en un toast), foco inicial en el primer campo, ENTER que envía, mensajes de RFC/CURP que describen la estructura, IMEI de lote que ya no se guarda vacío, y 14 etiquetas emparejadas con su control | ✅ Hecho — ver sección 9.20 |
| 22 | **Overhaul FASE 8 — Móvil de verdad:** las 14 tablas ocultan columnas en pantalla chica y avisan que hay más, botón de cerrar de 44px, pie de los expedientes alcanzable, teclado de marcación en teléfonos, escáner de lote que no tapa la tabla con el teclado, área táctil ampliada y área segura de iPhone | ✅ Hecho — ver sección 9.21 |
| 23 | **Overhaul FASE 9 — Sistema de diseño y rendimiento:** la descarga inicial a la mitad (644 → ~326 kB gzip) con rutas diferidas y exportadores bajo demanda, listas por tandas de 100, mapa que reconcilia marcadores en vez de recrearlos, geocodificación en lote con freno, el verde KOTAN como color primario con 4.77:1, y tokens de elevación, movimiento y capas | ✅ Hecho — ver sección 9.22 |
| 24 | **Overhaul FASE 10 — Accesibilidad, animación y pulido:** borrar una evidencia ya es posible con el dedo, los 11 pares de contraste que reprobaban AA corregidos con números medidos, de 0 a 19 nombres accesibles, el parpadeo de la cascada de entrada, `prefers-reduced-motion` respetado, enlace de salto y foco al cambiar de módulo | ✅ Hecho — ver sección 9.23 |
| 25 | **Cierre del overhaul:** relectura completa de este documento contra el código — cuatro «pendientes» que ya no lo eran, corregidos en su sitio; los ocho que sí lo son, listados con tamaño y motivo | ✅ Hecho — ver sección 9.24 |
| 26 | **Escanear con la cámara del celular:** el pendiente más viejo del proyecto (anotado en §4 desde el paso 1, con `html5-qrcode` instalado y sin usar). Lectura en cadena en la recepción de inventario y lectura simple en el alta de un GPS, con la librería cargada bajo demanda | ✅ Hecho — ver sección 9.25 |
| 27 | **Los cuatro remates de §9.24:** traspaso directo de un GPS entre vehículos, estado de cuenta imprimible en Reportes, el último acceso que nada escribía, y quitar la foto de perfil | ✅ Hecho — ver sección 9.26 |
| 28 | **Un solo lenguaje de formulario:** los nueve diálogos de alta/edición comparten ahora las mismas piezas (`Formulario.tsx`), el hueco del ícono que nunca llegaba al DOM, cuatro clases de Tailwind que no existían, la cabecera que se apretaba en el celular, el autocompletado del navegador apagado donde contaminaba el padrón y encendido donde ayuda, y la fecha de mantenimiento que después de las 18:00 proponía mañana | ✅ Hecho — ver sección 9.27 |
| 29 | **Pulido visual:** la franja gris de la barra de desplazamiento que cortaba la esquina redondeada de todos los diálogos, resplandor verde en el botón principal de cada pantalla (y el valor arbitrario de Tailwind que compilaba pero no generaba la clase), y la pastilla de las pestañas que ahora se desliza en las seis pantallas que las usan | ✅ Hecho — ver sección 9.28 |

### 9.1 Mapa de flota: solo direcciones, no rastreo en tiempo real

El mapa en `/mapa` ubica a los clientes (con vehículos asignados) usando su **dirección
registrada**, geocodificada con la Google Geocoding API (`VITE_GOOGLE_MAPS_API_KEY`, ya
provisionada). Esto NO es la posición real de los dispositivos GPS — es un punto de partida útil
mientras KOTAN no tenga conectada una fuente de posición en vivo de los rastreadores (Coban,
Teltonika, Sinotrack, Concox). Cuando definan esa fuente (típicamente la plataforma/API propia
del fabricante), se puede alimentar el mismo mapa con la posición real en vez de (o junto a) los
pines por dirección — decisión ya conversada con el usuario el 2026-08-25.

### 9.2 ~~Pendiente~~ Resuelto: el proyecto ya está en plan Blaze

Firebase ahora exige que el proyecto esté en el plan **Blaze** (pago por uso, con forma de pago
registrada) antes de poder crear el bucket de Cloud Storage y publicar `storage.rules`. El plan
**Spark** (gratuito) en el que está `kotan-seguridad` ya no permite aprovisionar Storage por
defecto. Esto es una decisión de facturación que debe hacer el dueño del proyecto directamente en
la consola (Configuración → Uso y facturación → Modificar plan) — no bloquea nada del sistema hoy
porque ningún módulo usa Storage todavía (las evidencias fotográficas de mantenimientos, Paso 6,
son las que eventualmente lo necesitarán). Blaze conserva una cuota gratuita generosa (Storage,
Firestore y Auth siguen sin costo dentro de límites amplios); solo se cobra si el uso los supera.
Cuando decidan actualizar el plan, avisen para publicar `storage.rules` (ya está escrito y listo
en el repo).

> **Actualización (2026-08-30, fase 2 del overhaul).** El proyecto **ya está en Blaze** y el bucket
> existe: al abrir el editor de reglas de Storage para publicar, lo vigente resultó ser el andamiaje
> por defecto de Firebase (`allow read, write: if request.time < timestamp.date(2026, 9, 24)`) — es
> decir, **el bucket estaba abierto a cualquiera en internet**, sin sesión, por 25 días más. Estaba
> vacío, así que no había nada expuesto, pero era escritura libre facturable. Se publicó una versión
> que exige sesión, valida tipo y tamaño (5 MB; jpeg/png/webp/heic/heif) y cierra todo lo demás, y se
> verificó contra el evaluador real. Ver §9.15.
>
> Lo único que queda abierto de este tema es una decisión del dueño: conceder el rol de IAM que
> permitiría a las reglas de Storage leer `/usuarios/{uid}` para distinguir por rol. Se publicó la
> versión que **no** lo necesita, que ya quita el peligro.

**Actualización 2026-08-25:** las evidencias fotográficas (INE, fotos de vehículo) ya NO
necesitan Storage — se resolvieron guardándose comprimidas directamente en Firestore (ver 9.3).
Este blocker de Blaze queda sin urgencia; solo volvería a importar si algún día se necesita
guardar archivos que no quepan ni comprimidos (videos, PDFs pesados, etc.).

**Actualización 2026-08-25 (más tarde), corrección importante: el proyecto SÍ está en plan
Blaze.** Al entrar a la consola de Firebase para publicar las reglas del módulo de Finanzas
(Paso 9), la página de resumen del proyecto mostró "Kotan Seguridad · Plan Blaze" con crédito
promocional de $5,025.45 MXN vigente hasta el 6 de octubre de 2026 — esto contradice todo lo
documentado arriba en esta sección, y también la razón que se dio en 9.7 para descartar una Cloud
Function con el Admin SDK. No quedó registro de cuándo ni quién cambió el plan entre sesiones.
**Esto no obliga a reconstruir nada de lo ya hecho** — la app secundaria de Firebase para crear
cuentas (9.7) y las evidencias como data URL en Firestore (9.3) siguen funcionando bien y no
tienen ninguna urgencia de cambiar — pero si en el futuro conviene una Cloud Function (por
ejemplo, para borrar cuentas de Auth de verdad en vez de solo desactivarlas, o mover archivos
pesados a Storage) ya es técnicamente posible sin pedirle nada nuevo al dueño del proyecto. Vale
la pena que alguien en KOTAN confirme en Configuración → Uso y facturación que efectivamente
quieren estar en Blaze (con una forma de pago registrada) y que no fue un cambio accidental.

### 9.3 Evidencias fotográficas (INE, fotos): guardadas en Firestore, no en Storage

El cliente pidió explícitamente no usar Firebase Storage y guardar las fotos "como texto" en
Firestore, sin comprimir. Eso último no es técnicamente posible: **un documento de Firestore no
puede pasar de 1 MiB (1,048,576 bytes)**, y una foto de celular sin comprimir normalmente pesa
3-8 MB — no cabe sin importar cómo se escriba el código. Se avisó de esta limitación antes de
construir y se implementó la versión más cercana posible a lo pedido:

- Cada foto se redimensiona (máx. 1280px de lado mayor) y comprime a JPEG en el navegador con
  `<canvas>` antes de guardarse (`src/utils/imageCompression.ts`, función
  `compressImageToDataUrl`), apuntando a ~700 KB para dejar margen amplio bajo el límite de 1 MiB.
- Se guarda como subcolección `evidencias` bajo el documento padre (hoy `clientes/{id}/evidencias`,
  un documento por foto) y no como un campo dentro del documento del cliente, así cada foto es
  independiente y el documento del cliente no crece sin límite.
- `src/services/evidenciaService.ts` es genérico (recibe `parentCollection` + `parentId`) y ya se
  reusa tal cual en `vehiculos/{id}/evidencias` (ver 9.4) — pensado para reusarse igual en
  `mantenimientos/{id}/evidencias` en el Paso 6, no reescribir esta lógica, solo llamarla con la
  colección/id correctos. `EvidenciasSection.tsx` (el componente de UI, no solo el servicio) es
  igual de genérico desde la sesión del 2026-08-25 — recibe `parentCollection`/`parentId`/`grupos`.
- Reglas de Firestore: cada subcolección `evidencias` necesita su propio bloque `match` (mismo
  nivel de acceso que el documento padre) — ya está hecho para `clientes`, `vehiculos` y, desde el
  Paso 6, también `mantenimientos` (grupo "Trabajo", ver 9.5).
- UX: la sección "Evidencias" solo aparece cuando ya existe el id del documento padre (no se puede
  subir una foto a un documento que aún no existe). En Clientes y Vehículos esto significa que el
  diálogo de "Nuevo..." se queda abierto después de crear (sin cerrar) para mostrar la sección y
  dejar subir fotos de inmediato, en vez de cerrar y obligar a reabrir en modo edición.

### 9.4 Vehículos: catálogo marca/modelo, foto+OCR de placa, autocompletar por VIN

Pedido del usuario: evitar typos en marca/modelo (ej. "Versa" vs "Bersa"), poder tomarle foto a
la placa para que se lea sola, fotos del vehículo, y que el VIN autocomplete lo más posible.
Implementado en `VehicleFormDialog.tsx`:

- **Catálogo marca/modelo** (`src/data/vehiculosCatalogo.ts`): Marca y Modelo se capturan con un
  `Select` en cascada (Modelo depende de la Marca elegida) en vez de texto libre. No es
  exhaustivo — cubre las marcas más comunes en México (autos, pickups, motos). Ambos campos
  tienen una opción "Otra/Otro" que revela un campo de texto libre, para no bloquear nunca el
  registro de un vehículo real solo porque no está en la lista.
- **Lectura de placa por foto** (`src/services/plateOcrService.ts`): botón de cámara junto al
  campo Placas → comprime la foto (reusa `imageCompression.ts`) → Google Cloud Vision API
  (`TEXT_DETECTION`, misma `VITE_GOOGLE_MAPS_API_KEY`) → un heurístico busca en el texto detectado
  el token que más se parece a una placa mexicana. **Las placas mexicanas no tienen un formato
  único** (varía por estado y año), así que esto es un lector de apoyo: siempre precarga el campo
  para que el usuario lo confirme o corrija, nunca lo da por bueno solo. La misma foto se guarda
  después como evidencia tipo "Placa" (no se comprime dos veces).
- **Autocompletar por VIN** (`src/services/vinService.ts`): al perder el foco el campo VIN, si
  tiene 17 caracteres válidos, se consulta la API pública del NHTSA (vPIC, EE. UU., sin costo ni
  API key) y se rellenan marca/modelo/año **solo si están vacíos** — nunca pisa algo que el
  usuario ya haya capturado, y solo corre al crear (no al editar). Como es una base de datos
  estadounidense, es mejor esfuerzo para vehículos del mercado mexicano — puede venir incompleta o
  con el nombre del modelo distinto al comercial local; siempre queda editable.
- **Evidencias**: mismo patrón que Clientes (9.3) — subcolección `vehiculos/{id}/evidencias`, con
  grupos "Placa" y "Fotos del vehículo". A diferencia de la INE de un cliente, estas fotos NO son
  información sensible, así que el acceso es `isStaff()` (igual que el resto de `vehiculos`) en
  vez de restringido a Admin/Operador — un técnico en campo es justo quien las sube.

### 9.5 Mantenimientos y traspasos de GPS (Paso 6)

Módulo en `/mantenimientos` (`src/modules/maintenance/`): tickets de servicio que, al marcarse
como completados, ejecutan la acción real sobre el GPS — no es solo una bitácora manual.

- **`mantenimientos`** (`mantenimientoService.ts`): `tipoServicio` (INSTALACION_NUEVA,
  REVISION_PREVENTIVA, CAMBIO_GPS, FALLA_CABLEADO_CORTE, DESMONTE), `estatus` (PENDIENTE,
  EN_PROCESO, COMPLETADO), técnico responsable, fecha programada/realizada, observaciones.
- **La acción sobre el GPS ocurre al transicionar el ticket a "Completado"**, no antes — mientras
  el ticket está Pendiente/En proceso es solo un registro de intención. `MaintenanceFormDialog.tsx`
  detecta esa transición (`estatus` pasa a COMPLETADO por primera vez) y, según `tipoServicio`,
  llama a las funciones transaccionales **ya existentes** de `gpsService.ts` (no se reimplementó
  lógica de transacciones nueva — decisión deliberada, ver más abajo):
  - `CAMBIO_GPS` / `DESMONTE`: primero `desinstalarGpsDeVehiculo` (el técnico elige destino:
    EN_STOCK o EN_REPARACION).
  - `INSTALACION_NUEVA` / `CAMBIO_GPS`: después (o directo, si no había GPS previo) llama a
    `instalarGpsEnVehiculo` con un GPS elegido de los que están en stock.
  - Ambas llamadas ya escriben automáticamente a `historial_gps_traspasos` (comportamiento
    heredado de `gpsService.ts`, sin cambios).
  - **Caso borde conocido — `CAMBIO_GPS` parcialmente fallido:** el desmonte y la instalación son
    dos transacciones separadas (cada función de `gpsService.ts` es atómica por sí sola, pero las
    dos juntas no lo son). Si el desmonte se completa pero la instalación del GPS nuevo falla
    después (ej. se pierde la conexión a media operación), el ticket queda en un estado
    intermedio real: el vehículo se quedó sin GPS. El diálogo distingue este caso en el mensaje de
    error para que quede claro qué sí se alcanzó a hacer, pero no hay rollback automático — hay
    que reintentar manualmente la instalación (el ticket se puede volver a guardar).
  - **Por qué se reusó `gpsService.ts` en vez de escribir transacciones nuevas:** este sandbox no
    tiene salida de red hacia Firebase, así que ninguna lógica transaccional nueva se puede probar
    de extremo a extremo aquí. Reusar funciones ya probadas en producción (Vehículos) es más
    seguro que escribir y no poder verificar código transaccional nuevo.
- **Técnico responsable** (`Select` en el formulario): lista de `usuarios` activos vía
  `src/services/usuarioService.ts` (`listarStaffActivo`, sin filtro de rol — cualquier staff
  activo puede ser el técnico). Esto exigió ampliar `firestore.rules`: la regla de lectura de
  `usuarios` era `isSignedIn() && (uid propio || isAdmin())`, que permite leer el documento propio
  pero **no** permite hacer `list`/query de la colección completa si no eres Admin — el picker se
  quedaba vacío para Operadores/Técnicos. Se cambió a `allow read: if isStaff();` (ya publicado en
  la consola).
- **Evidencias del trabajo**: mismo patrón que Clientes/Vehículos (9.3) — se agregó el grupo
  `"Trabajo"` a `TipoEvidencia` y el bloque `match /mantenimientos/{id}/evidencias/{id}` en
  `firestore.rules`. Aparece igual que en los otros módulos: solo después de crear el ticket
  (`<fieldset disabled>` sobre los campos, botón "Listo").
- **Pestaña "Historial de traspasos GPS"** (segunda pestaña de `/mantenimientos`, componente
  `Tabs` nuevo en `src/components/ui/tabs.tsx` sobre `@radix-ui/react-tabs` — ya estaba instalado
  como dependencia sin usar, cero paquetes npm nuevos): tabla de solo lectura sobre
  `historial_gps_traspasos`, que hasta ahora se escribía pero no se mostraba en ningún lado de la
  UI.
- **Gap conocido, hoy parcialmente resuelto:** el caso frecuente —*este vehículo cambia de GPS*—
  sí tiene flujo desde la fase 3 del overhaul: un ticket de tipo `CAMBIO_GPS` en Mantenimientos
  llama a `cambiarGpsDeVehiculo`, que quita el viejo y pone el nuevo **en una sola transacción**
  (ver §9.16). Lo que sigue sin botón es el otro caso: `traspasarGpsAVehiculo` —*este GPS pasa a
  otro vehículo*, sin tocar stock— que existe y está probado en `gpsService.ts` pero **no lo llama
  ninguna pantalla**. Hoy ese movimiento se hace desmontando a stock y volviendo a instalar, que
  deja dos eventos en la bitácora en vez de uno. Si KOTAN lo necesita seguido, es media hora de
  trabajo: la función ya está escrita.

### 9.6 Dashboard con datos reales y Reportes PDF/Excel (Paso 7)

**Dashboard (`src/modules/dashboard/Dashboard.tsx`).** No existe una colección ni un servicio de
"estadísticas" — el Dashboard se suscribe con las mismas funciones `subscribeXxx` que ya usan
Vehículos/Clientes/Inventario/Mantenimientos, y deriva todo con `useMemo`:

- 6 tarjetas KPI: clientes activos, vehículos activos, GPS instalados, vehículos activos sin GPS
  (alerta), mantenimientos abiertos (con conteo de vencidos), GPS que necesitan atención (en
  reparación + extraviados + de baja). Las tarjetas de alerta se resaltan en ámbar
  (`text-warning`, ya definido en `tailwind.config.js`) cuando el número es mayor a cero.
  "Vencido" para un mantenimiento se calcula contra un timestamp (`horaCorte`) que se fija en el
  callback del listener de `mantenimientos`, no directamente con `Date.now()` durante el render
  — oxlint (`react/purity`) marca como problema leer un valor impuro mientras se renderiza; el
  patrón correcto es capturarlo en un efecto/callback y guardarlo en estado.
- "Inventario GPS por estatus": barras horizontales simples con `<div>` + `width: %` (no hay
  librería de gráficas instalada — se decidió no agregar una para 5 barras).
- "Próximos mantenimientos": los siguientes 6 tickets no completados, ordenados por
  `fechaProgramada` ascendente.
- "Actividad reciente de GPS": últimos 8 eventos de `historial_gps_traspasos` con ícono por tipo
  de evento.
- Ambos paneles laterales llevan un link a `/reportes` o `/mantenimientos` para profundizar.

**Reportes (`src/modules/reports/`).** Pantalla de exportación a PDF/Excel, con una pestaña por
colección principal (Vehículos, Clientes, Inventario GPS, Mantenimientos, Historial de
traspasos), cada una con su propio buscador/filtro de estatus — igual que las tablas de sus
módulos respectivos. Principio de diseño: **"lo que ves filtrado es lo que se exporta"** — el
botón de PDF/Excel exporta exactamente las filas visibles en pantalla en ese momento, no toda la
colección sin filtrar.

- `src/services/reportService.ts`: dos helpers genéricos, `exportarPDF` (jsPDF +
  jspdf-autotable) y `exportarExcel` (SheetJS `xlsx`). No conocen nada del dominio — reciben
  encabezados y filas ya formateadas como texto. Ambos paquetes ya estaban en `package.json` sin
  usarse desde el scaffold inicial (igual que pasó con `@radix-ui/react-tabs` en el Paso 6) — se
  aprovecharon en vez de instalar algo nuevo.
- `src/modules/reports/ReportTable.tsx`: tabla de solo lectura + botones "Excel"/"PDF",
  compartida por las 5 pestañas.
- `src/modules/reports/ReportTabs.tsx`: un componente por colección (`VehiculosReportTab`,
  `ClientesReportTab`, `InventarioReportTab`, `MantenimientosReportTab`, `HistorialReportTab`),
  cada uno con su búsqueda/filtro y su mapeo de columnas.
- `src/modules/reports/ReportsPage.tsx`: un único punto con las 5 suscripciones en tiempo real
  (evita que cada pestaña repita la misma lectura de Firestore), organizado con el componente
  `Tabs` del Paso 6.
- Acceso restringido a ADMIN/OPERADOR_CABINA en `Sidebar.tsx` (los técnicos no lo necesitan) —
  ya estaba así desde que se creó la ruta placeholder, no fue necesario tocar `firestore.rules`
  porque Reportes solo lee lo que esas colecciones ya permiten leer a cualquier `isStaff()`.

**Refactor menor:** `formatFecha` (antes solo en `MaintenancePage.tsx`) se movió a
`src/utils/format.ts` junto con `formatFechaHora` (nueva, incluye hora — usada en "Actividad
reciente" del Dashboard), para no repetir la misma función en cada módulo nuevo que muestra
fechas.

### 9.7 Módulo de Usuarios: alta de cuentas y permisos por módulo por persona (Paso 8)

**Modelo de permisos de dos capas.** `firestore.rules` sigue siendo la única frontera de
seguridad real y **no se tocó en este paso** — sigue decidiendo todo por `rol`
(ADMIN/OPERADOR_CABINA/TECNICO) exactamente igual que antes. Lo nuevo es un campo opcional
`modulosPermitidos?: ModuloApp[]` en `usuarios/{uid}` (`src/types/usuario.ts`) que un Admin ajusta
por persona desde este módulo, y que solo controla **qué aparece en el Sidebar y qué rutas puede
abrir** cada quien (`src/components/layout/Sidebar.tsx`, `src/components/layout/ProtectedRoute.tsx`
vía la nueva prop `modulo`). Nunca se lee ese campo directamente: todo pasa por
`src/utils/permisos.ts` (`modulosDeUsuario`/`tieneAccesoModulo`), que si el campo no existe
(cuentas creadas antes de este paso) usa `MODULOS_POR_DEFECTO_ROL[rol]` como respaldo — ver
`src/types/common.ts`. Como esta capa solo puede **restringir** lo que un rol ya podría ver, nunca
ampliarlo más allá de lo que `firestore.rules` permite escribir, no introduce ninguna exposición de
seguridad nueva.

Los 6 módulos ajustables son Clientes, Vehículos, Mapa de flota, Inventario GPS, Mantenimientos y
Reportes. Dos ítems del Sidebar quedan **fuera** de esta lista a propósito, siempre atados solo al
rol: Dashboard (todo el staff activo lo ve) y **Usuarios**, que solo ve `rol === "ADMIN"` — así
ningún Admin puede, ni por accidente, darle a otra persona acceso a administrar cuentas ajenas.

**Cambio de comportamiento para cuentas TECNICO existentes.** `MODULOS_POR_DEFECTO_ROL.TECNICO`
quedó en `["inventario", "mantenimientos"]` (antes, sin este módulo, cualquier staff activo veía
Clientes/Vehículos/Mapa sin restricción — solo Reportes y Usuarios ya estaban restringidos por
rol). Esto refleja el alcance de ese rol descrito en la sección 7, pero en la práctica significa
que **cualquier cuenta TECNICO ya existente deja de ver Clientes/Vehículos/Mapa en el Sidebar en
cuanto se suba este cambio**, porque su documento no tiene `modulosPermitidos` guardado todavía y
cae al valor por defecto. Si en la operación real los técnicos sí necesitan entrar a Clientes o
Vehículos, hay que abrir Usuarios → editar a cada técnico → marcar esas casillas manualmente; no
es algo que se corrija solo.

**Alta de cuenta sin cerrar la sesión del Admin (`src/services/usuarioService.ts`,
`crearUsuarioCompleto`).** `createUserWithEmailAndPassword` firma automáticamente como el usuario
recién creado en la instancia de Auth que se le pase — usar la app principal habría desconectado
al Admin a media operación. Se resuelve con una **app secundaria de Firebase efímera**
(`initializeApp(firebaseConfig, nombreUnico)`, de ahí que `firebaseConfig` ahora se exporte desde
`src/lib/firebase.ts`): se crea la cuenta con la instancia de Auth de esa app aislada, se cierra su
sesión y se destruye la app (`deleteApp`) en un `finally`, sin tocar nunca la sesión del Admin en
la app principal. Si falla el guardado del perfil en Firestore después de que Auth ya se creó
correctamente, se avisa explícitamente en el mensaje de error — esa cuenta de Auth ya existe y hay
que completarla desde "Editar", no se puede deshacer desde el cliente.

Alternativa descartada: Cloud Function con el Admin SDK (`admin.auth().createUser`) es el enfoque
"correcto" de backend; en su momento se descartó porque requiere plan Blaze y este proyecto
figuraba en Spark. **Corrección (2026-08-25, ver 9.2): el proyecto resultó estar en Blaze** — la
opción ya es técnicamente viable, pero no hay necesidad real de migrar: la app secundaria de
Firebase de arriba ya funciona correctamente y evita la complejidad de desplegar y mantener una
Cloud Function aparte.

**Contraseñas: nunca las maneja el Admin.** No existe (ni puede existir sin Admin SDK) un endpoint
para que el Admin fije o cambie la contraseña de otra persona directamente. `UserFormDialog`
ofrece dos caminos al crear una cuenta: enviar el correo estándar de Firebase
(`sendPasswordResetEmail`) para que la persona misma la establezca (default, recomendado), o que
el Admin capture una temporal legible (alfabeto sin caracteres ambiguos I/l/1/O/0) para
dictarla/anotarla — en ambos casos la persona puede cambiarla después. El mismo correo de
"restablecer contraseña" está disponible como acción rápida por fila en la tabla, para cuentas que
ya existen (se les olvidó, o se quiere forzar un cambio).

**`UsersAdminPage.tsx` / `UserFormDialog.tsx`.** Tabla con búsqueda (nombre/correo), filtro por
rol y por estatus, columna de badges con los módulos efectivos de cada quien
(`modulosDeUsuario`), y acciones por fila: enviar correo de contraseña, activar/desactivar,
editar. El diálogo de alta/edición cambia campos según el modo — el correo no se puede editar una
vez creada la cuenta (si está mal, se desactiva esa cuenta y se da de alta una nueva) — y cambiar
el rol reinicia la selección de módulos a lo típico de ese rol (el Admin la puede ajustar después).
Auto-protección: nadie puede cambiarse su propio rol ni desactivar su propia cuenta desde aquí
(se quedaría sin forma de deshacerlo); tiene que pedírselo a otro Admin.

**Pendiente, fuera de alcance de este paso:**
- `ultimoLogin` existe en el tipo `Usuario` pero nada lo actualiza todavía (ningún listener escribe
  ese campo al iniciar sesión) — si se agrega a la tabla en el futuro, siempre mostrará "—".
- Los módulos son visibilidad de navegación, no permisos de acción por CRUD (crear/editar/borrar
  dentro de un módulo). Por ejemplo, si un Admin le diera "Clientes" a un Técnico, ese Técnico
  podría **ver** la lista de clientes, pero cualquier intento de crear/editar seguiría fallando
  contra `firestore.rules` (que sigue exigiendo `isAdmin()` o `isOperador()` para escribir ahí) —
  vería el error de Firestore, no un mensaje amigable explicándolo.
- No hay borrado de cuentas (ni de Firestore ni de Auth) desde la UI — desactivar (`activo: false`)
  es la única forma de retirar acceso, consistente con el resto del sistema (nada se borra
  permanentemente, ver sección 5).

### 9.8 Módulo de Finanzas: registro de pagos, atrasos y estado de cuenta (Paso 9)

**Modelo de facturación: por vehículo, y apagado por defecto.** Cada `Vehiculo` tiene dos campos
opcionales nuevos, `cuotaMensual` y `fechaInicioCobro` (`src/types/vehiculo.ts`, capturables en el
mismo diálogo de alta/edición, sección "Facturación del servicio de monitoreo"). Un vehículo sin
`cuotaMensual` (o en $0) se considera **no facturable** — no aparece en ningún cálculo de atrasos
ni en las tablas de Finanzas, ni suma al KPI de cartera vencida del Dashboard. Esto es deliberado:
todos los vehículos que ya existían antes de este módulo tienen su `fechaCreacion` marcada por
cuándo se digitalizaron en esta app, no por cuándo arrancó su servicio real — si el cálculo hubiera
asumido facturación automática desde esa fecha, el día que se activara este módulo le habría
"inventado" meses de deuda a clientes que en la realidad están al corriente. Por eso el arranque de
facturación de cada vehículo lo declara un Admin/Operador explícitamente (`cuotaMensual` +
opcionalmente `fechaInicioCobro`; si no se define esta última, se usa `fechaCreacion` del
vehículo). **En la práctica esto significa que, recién subido este módulo, nadie aparece debiendo
nada hasta que se le configure una cuota a los vehículos que sí se cobran.**

**Un pago puede cubrir varios vehículos y varios meses a la vez.** El documento `Pago`
(`src/types/pago.ts`, colección `pagos`) guarda `vehiculoIds: string[]` (0, 1 o varios — pensado
para un cliente con flota que paga todas sus unidades en una sola transacción) y
`periodos: string[]` con formato `"YYYY-MM"` (pensado para alguien que se pone al corriente de
varios meses atrasados de una vez). `periodos` solo tiene sentido cuando
`concepto === "Mensualidad"` — para "Instalación"/"Reparación"/"Otro" siempre se guarda vacío.
Como el resto del proyecto, `Pago` no denormaliza nombres de cliente/vehículo — solo guarda los
ids, y `PaymentFormDialog.tsx`/`FinancePage.tsx` resuelven los nombres con un `Map` armado en
`useMemo`, igual que Mantenimientos.

**Cálculo de atrasos centralizado (`src/utils/facturacion.ts`).** Una sola función de entrada,
`calcularResumenFinanzas(clientes, vehiculos, pagos, periodoHoy)`, agrupa pagos por vehículo,
compara los períodos que un vehículo facturable "debería" tener pagados (desde su inicio de cobro
hasta `periodoHoy`) contra los que sí tienen un pago de tipo Mensualidad registrado, y agrega ese
resultado por cliente. La usan igual el Dashboard (tarjeta "Cartera vencida") y `FinancePage.tsx`
(tabla completa de estado de cuenta), para no mantener la misma lógica de agrupación
cliente→vehículos→pagos en dos archivos distintos. Ninguna función de este archivo llama
`Date.now()`/`new Date()` internamente — `periodoHoy` siempre se calcula afuera (en un `useEffect`
o dentro del callback de la suscripción a `pagos`, igual que el patrón ya existente `horaCorte`
del Dashboard) y se le pasa ya listo, para poder usarlas libremente dentro de `useMemo` sin chocar
con la regla de pureza del render de oxlint (`react/purity`).

**`FinancePage.tsx` (`/finanzas`).** Tres tarjetas KPI (cartera vencida, cobrado este mes,
clientes facturados) y dos pestañas: "Estado de cuenta" (una fila por cliente con al menos un
vehículo facturable, ordenados con los atrasados primero, expandible para ver el desglose por
vehículo, con acción rápida "Registrar pago" que pre-llena a ese cliente) e "Historial de pagos"
(la bitácora completa, con búsqueda y filtro por concepto, y acción de editar por fila).
`PaymentFormDialog.tsx` es el formulario de alta/edición: cliente → lista de vehículos de ese
cliente (checkboxes, se limpia sola si cambias de cliente) → concepto → selector de mes(es) (solo
si el concepto es Mensualidad, con botón para agregar/quitar meses) → monto (autosugerido como
cuota × número de meses seleccionados, hasta que el usuario lo toque manualmente) →
método/fecha/referencia/notas, más un recordatorio de cuánto deben los vehículos seleccionados
antes de registrar el pago.

**Acceso (`firestore.rules`).** Mismo nivel que Clientes: cualquier staff activo (incluyendo
Técnico, si un Admin le da visibilidad del módulo desde Usuarios) puede **leer** pagos y estado de
cuenta — útil para que alguien en campo sepa si un cliente está al corriente antes de una visita —
pero solo ADMIN/OPERADOR_CABINA pueden **escribir** (crear o editar pagos). Un Técnico con el
módulo "Finanzas" habilitado en Usuarios vería la página, pero cualquier intento de guardar un
pago fallaría contra las reglas — los técnicos no manejan dinero. Reglas publicadas en producción
el 2026-08-25.

**Pendiente, fuera de alcance de este paso:**
- No hay borrado de pagos desde la UI, solo alta y edición — consistente con el resto del sistema
  (nada se borra permanentemente, sección 5). Un pago capturado por error se corrige editándolo,
  no eliminándolo.
- Reportes solo exporta la bitácora cruda de pagos (pestaña "Pagos" en `/reportes`) — todavía no
  exporta una versión imprimible del estado de cuenta/atrasos por cliente; esa vista solo vive
  dentro de Finanzas.
- La facturación es mensual únicamente (no hay cuotas quincenales/anuales, ni descuentos o
  recargos automáticos por pago tardío).

### 9.9 Bug de guardado (Firestore + campos vacíos) y escaneo de INE en Clientes (Paso 10)

**El bug: "No se pudo guardar el cliente. Revisa tu conexión a Firebase e intenta de nuevo."**
Reportado por el usuario al intentar crear un cliente con RFC (o correo, o empresa/razón social)
en blanco. La causa NO era de conexión: `ClientFormDialog.tsx` arma los datos a guardar con el
patrón `campo: valor?.trim() || undefined` para omitir campos opcionales vacíos — un patrón que
resultó estar repetido en casi todos los `services/` del proyecto (`evidenciaService.ts`,
`pagoService.ts`, `mantenimientoService.ts`, `vehiculoService.ts`). El SDK modular de Firestore,
por default, **lanza una excepción en cuanto `addDoc`/`updateDoc` recibe cualquier campo con valor
`undefined`** ("Unsupported field value: undefined") — la intención de ese patrón siempre fue
"omite este campo", pero Firestore lo rechaza en vez de omitirlo. El `catch` genérico de cada
formulario atrapaba esa excepción y mostraba el mismo mensaje de "revisa tu conexión", que no
tiene nada que ver con la causa real — de ahí que "se viera todo raro" (la app seguía
funcionando normal para todo lo demás, porque el problema era específico a esa combinación exacta
de campos vacíos en ESE guardado).

**Corrección, en un solo lugar (`src/lib/firebase.ts`):** `getFirestore(app)` cambió a
`initializeFirestore(app, { ignoreUndefinedProperties: true })`. Con esta opción, Firestore omite
los campos `undefined` en vez de rechazar todo el escrito — exactamente el comportamiento que el
patrón `|| undefined` ya asumía en todos lados. Esto corrige el bug no solo en Clientes, sino en
cualquier módulo que tuviera el mismo patrón (Vehículos, Mantenimientos, Pagos, Evidencias),
aunque no se hubiera reportado todavía ahí. Único cuidado a futuro: con esta opción activa, un
`updateDoc({ campo: undefined })` ya NO borra un campo existente (solo lo omite del escrito) — para
borrar un campo de verdad hay que usar `deleteField()` explícitamente (ver `setFotoPerfilCliente`
en `clienteService.ts` como ejemplo).

**Escaneo de INE con autocompletado.** Pedido del usuario: poder cargar la INE al dar de alta un
cliente, que se autocompleten los datos relevantes de la persona, y que se recorte solo la foto de
su rostro para usarla como avatar del cliente — reusando las APIs de Google Cloud que ya tenía
habilitadas (Cloud Vision, entre otras). Implementado en `src/services/ineOcrService.ts`,
siguiendo el mismo criterio que la lectura de placas (`plateOcrService.ts`, sección 9.4): **lector
de apoyo, nunca fuente de verdad**.

- Una sola llamada a Cloud Vision pide dos features a la vez: `TEXT_DETECTION` (todo el texto
  impreso) y `FACE_DETECTION` (para recortar el rostro) — misma `VITE_GOOGLE_MAPS_API_KEY` que ya
  usa la lectura de placas, sin variables de entorno nuevas.
- `extraerCampos` es una heurística basada en las etiquetas que suele traer impresa la credencial
  ("NOMBRE", "DOMICILIO", "FECHA DE NACIMIENTO") más una búsqueda de patrón fijo para el CURP (18
  caracteres con formato muy distintivo, así que se busca en todo el texto sin depender de que la
  etiqueta "CURP" se haya leído bien). El formato de la INE ha cambiado varias veces a lo largo de
  los años, así que esta heurística puede fallar o venir incompleta — por diseño, **nunca bloquea
  la captura manual** y **nunca sobreescribe un campo que el usuario ya haya escrito** (mismo
  criterio que `decodeVin` en `vinService.ts`).
- El rostro detectado se recorta con margen extra (más arriba, para frente/cabello) directamente
  con `<canvas>` sobre la misma imagen ya comprimida, y se vuelve a comprimir a una miniatura
  cuadrada de unos cuantos KB — no reusa el presupuesto de 700 KB de `imageCompression.ts` porque
  para un avatar pequeño no hace falta.
- Campos nuevos en `Cliente` (`src/types/cliente.ts`): `curp?`, `fechaNacimiento?` (Timestamp,
  mismo patrón mediodía-local que `fechaInicioCobro` de Vehículo) y `fotoPerfilDataUrl?` (el
  recorte de rostro, guardado directamente en el documento del cliente — no como evidencia aparte,
  porque así está disponible de inmediato para mostrarlo como avatar en la tabla de Clientes sin
  tener que suscribirse a la subcolección de evidencias solo para eso).
- La foto COMPLETA de la INE sí se guarda como evidencia normal (`clientes/{id}/evidencias`, tipo
  "INE") vía `subirEvidenciaComprimida` — el mismo lugar donde ya vivía la carga manual de INE
  desde antes (sección 9.3). El botón nuevo "Escanear INE" es un camino más rápido que además
  autocompleta el formulario; **no reemplaza** la carga manual, que sigue disponible tal cual para
  fotos adicionales o cuando el escaneo automático no funciona bien.
- Momento en que se guarda la evidencia/avatar: si el cliente ya existe (editando, o ya se creó en
  esta misma sesión del diálogo) se guarda de inmediato al escanear. Si es un alta nueva y todavía
  no hay id, el resultado del escaneo se queda en memoria (`ineParaGuardarAlCrear`) y se persiste
  justo después de que `crearCliente` obtiene el id — ver `ClientFormDialog.tsx`.
- El botón de escaneo vive dentro del mismo `<fieldset>` que el resto del formulario, así que
  queda deshabilitado igual que los demás campos durante la breve fase de "cliente ya creado, solo
  faltan evidencias" — en ese momento ya no tiene nada que autocompletar, así que no hace falta
  que siga disponible ahí (la carga manual de INE en Evidencias sigue funcionando normal).

**Pendiente, fuera de alcance de este paso:**
- La heurística de `extraerCampos` no se probó contra fotos reales de INE (el sandbox de Claude no
  tiene forma de generar ni obtener una) — quedó escrita y documentada con el mismo criterio de
  "mejor esfuerzo" que el resto de los lectores OCR del proyecto, pero vale la pena que el primer
  uso real en campo se revise con calma para ver qué tan bien lee las credenciales que maneja
  KOTAN.
- No hay un botón para quitar/reemplazar el avatar una vez guardado (sí se puede volver a escanear
  la INE para sobreescribirlo, o subir otra foto de perfil no existe todavía como acción directa).
- El costo de Cloud Vision por escaneo ahora es el doble que antes (dos features por imagen en vez
  de una) — sigue siendo la misma API/facturación que ya tenían habilitada para placas, y con el
  proyecto en plan Blaze (sección 9.2) esto no debería ser un problema, pero es la primera vez que
  el proyecto pide dos features en una sola llamada a Vision.

### 9.10 Expediente del cliente (vista de detalle) y lightbox de evidencias (Paso 11)

**Pedido del usuario:** que después de registrar un cliente haya un ícono de persona junto a su
nombre que, al hacer click, despliegue toda la información capturada de ese cliente, y que dentro
de esa vista, dar click en la INE muestre la foto completa (no solo el recorte usado como avatar).
La referencia visual que mandó (una app de "Expediente Oficial de Beneficiario" para censo
político/social) **no se copió** — es un dominio de datos completamente distinto (nivel de
simpatía, grupos asignados, sindicatos, historial de apoyos) que no aplica a KOTAN. Solo se tomó el
patrón de interacción: ícono → click → expediente con la info ya capturada, con fotos ampliables.

- **`src/modules/clients/ClientDetailDialog.tsx` (nuevo).** Diálogo de solo lectura que muestra el
  avatar, nombre, empresa/razón social, badges de tipo y estatus, y todos los campos capturados
  (teléfono, correo, RFC, CURP, fecha de nacimiento, dirección, "cliente desde") en una cuadrícula
  de dos columnas. Debajo reusa `EvidenciasSection` tal cual (mismo componente que usa el formulario
  de edición), así que las evidencias del cliente (incluida la INE) se ven y se pueden
  subir/eliminar desde aquí también — no es una copia de datos, es la misma subcolección en vivo.
  Trae un botón "Editar cliente" en el pie que cierra este diálogo y abre `ClientFormDialog` para
  el mismo cliente (mismo flujo de edición que ya existía, sin duplicar lógica).
- **Ícono clickeable, no uno nuevo.** El círculo con foto/ícono de persona (`UserRound`) que ya
  existía junto al nombre en la tabla de Clientes (agregado en el paso anterior, sección 9.9, como
  avatar) ahora está envuelto en un botón — es exactamente el "ícono de persona junto a su nombre"
  que pidió el usuario, así que no se agregó un segundo ícono redundante. Al hacer click abre el
  expediente de ese cliente (`ClientsPage.tsx`: nuevo estado `clienteViendoDetalle`).
- **Lightbox en `EvidenciasSection.tsx` (beneficia a Clientes, Vehículos y Mantenimientos por
  igual, ya que los tres módulos reusan este mismo componente).** Antes, cada miniatura de
  evidencia (64×64) solo tenía un botón de eliminar que cubría el 100% del área con
  `absolute inset-0` — invisible hasta el hover, pero *siempre* capturaba el click aunque no se
  viera, porque `opacity-0` no quita el hit-testing. Se corrigió con
  `pointer-events-none` + `group-hover:pointer-events-auto` en ese overlay, para que solo intercepte
  clicks cuando realmente está visible; debajo se agregó un botón que envuelve la imagen y abre un
  `Dialog` con la foto a tamaño completo (`max-h-[70vh]`, `object-contain`) más el nombre del grupo
  y la fecha de subida. Así, dar click en la miniatura de INE dentro del expediente (o en cualquier
  miniatura de cualquier módulo) muestra la foto completa tal como se guardó.

**Pendiente, fuera de alcance de este paso:**
- El expediente muestra un "snapshot" del cliente tomado al momento del click (mismo patrón que ya
  usa `clienteEditando` para el formulario de edición) — si alguien más edita ese cliente mientras
  el expediente sigue abierto, los campos de arriba no se refrescan solos hasta cerrarlo y volverlo
  a abrir (las evidencias sí son en vivo, porque `EvidenciasSection` tiene su propia suscripción).
- No se agregó botón para descargar/imprimir el expediente — si KOTAN lo necesita más adelante
  (para compartir un expediente con otra persona, por ejemplo), se puede agregar exportando a PDF
  con `jspdf`, que ya está instalado y en uso en el módulo de Reportes.

### 9.11 Auditoría UX del módulo de Clientes — estilo Apple (Paso 12)

**Aviso importante para quien retome esto después:** entre el Paso 11 (sección 9.10) y este paso,
el usuario usó **otra herramienta de IA** para seguir desarrollando este mismo repositorio en
paralelo — con su propio historial de `git` (remoto en GitHub, `NapoelonBonaparty/Kotan-Fleet`).
Esa herramienta agregó, entre otras cosas: un layout nuevo con sidebar categorizada y reloj en
tiempo real (`src/components/layout/`). También cambió la identidad visual: `src/index.css` ahora
usa el verde oficial de KOTAN (`#00C04B`) en `--border`, `--ring`, `--accent` y `--success`, con una
sombra sutil verde aplicada globalmente a cualquier elemento `rounded-* border` o `.card`.

**Importante — verificado archivo por archivo (`diff`) antes de escribir esto, no asumido por los
mensajes de commit**, para que la siguiente sesión sepa exactamente en qué puede confiar de las
secciones 9.1–9.10 y en qué no:

- **Reconstruidos casi por completo** (la lógica/estructura interna cambió mucho, no solo estilo):
  `ClientsPage.tsx` (~220 → ~750 líneas: tarjetas KPI, filtro de documentación/geolocalización,
  columna de flota asignada), `ClientDetailDialog.tsx` (~120 → ~670 líneas: pasó de un diálogo de
  solo lectura simple a un "expediente" de 2 columnas con pestañas de Vehículos/Evidencias/Pagos),
  `VehiclesPage.tsx` (~220 → ~740 líneas) y `Sidebar.tsx` (~85 → ~200 líneas: categorías, reloj).
- **Extendidos de forma moderada** (crecieron pero siguen siendo la base que ya existía):
  `FinancePage.tsx`, `MaintenancePage.tsx`, `Navbar.tsx`, `Login.tsx`, `AppLayout.tsx`.
- **Archivos nuevos que no existían antes:** `components/layout/LiveClock.tsx` y
  `MobileBottomNav.tsx`, `modules/inventory/{BatchRowEditDialog,GpsFormDialog,GpsHistoryDialog,
  GpsStatusDialog}.tsx`, `modules/vehicles/VehicleDetailDialog.tsx`, `assets/logo.svg`. Más ajustes
  puntuales: `App.tsx` (agregó `basename` al router para GitHub Pages), `validators.ts` (validadores
  de IMEI/GPS nuevos), `ineOcrService.ts` (un fallback de API key hardcodeado).
- **Sin tocar en absoluto (idénticos byte a byte a como quedaron en la sección 9.x correspondiente):**
  `ClientFormDialog.tsx`, `EvidenciasSection.tsx`, `IneScanButton.tsx`, `PaymentFormDialog.tsx`,
  `MaintenanceFormDialog.tsx`, `VehicleFormDialog.tsx`, `GpsAssignDialog.tsx`,
  `UsersAdminPage.tsx`/`UserFormDialog.tsx`, `Dashboard.tsx`, y — importante — **el módulo de Mapa
  (`FleetMapPage.tsx`) y el de Reportes (`ReportsPage.tsx`/`ReportTable.tsx`/`ReportTabs.tsx`)
  completos.** Es decir: los gaps que ya estaban documentados para Mapa y Reportes (secciones 9.1 y
  9.6) siguen aplicando tal cual, sin cambios.

En resumen: para Mapa, Reportes, Dashboard, Usuarios, Mantenimientos (formulario), Finanzas
(formulario) y todo lo de Clientes salvo los dos archivos de esta sección 9.11, las secciones 9.1 a
9.10 siguen siendo una descripción confiable del código actual. Donde SÍ hay que dudar y confirmar
con `git log` + lectura directa del archivo antes de apoyarte en una sección vieja es en
`ClientsPage.tsx`, `ClientDetailDialog.tsx`, `VehiclesPage.tsx`, `Sidebar.tsx`, y en menor medida
`FinancePage.tsx`/`MaintenancePage.tsx`/`Navbar.tsx`/`Login.tsx`. Esta sección (9.11) sí describe el
estado actual de los dos archivos que toca.

**Pedido del usuario:** auditar el módulo de Clientes para que dar de alta un cliente nuevo se
sienta cómodo, fácil e intuitivo, y después mejorar también el expediente (la vista de detalle con
pestañas). Estilo "Apple": animaciones, minimalismo, sin perder nada de la funcionalidad que ya
existía. Alcance explícito: **solo el módulo de Clientes**, ningún otro módulo.

- **Fase 1 — `src/modules/clients/ClientFormDialog.tsx` (alta/edición de cliente).** Este archivo
  se había rediseñado en la sesión *antes* de descubrir el desarrollo en paralelo — al comparar
  contra el archivo real del usuario resultó que esta herramienta nunca lo tocó, así que el
  rediseño se sincronizó tal cual, sin ningún ajuste. Cambios: layout por secciones con "kicker"
  en mayúsculas en vez de tarjetas con borde (menos cajas, más aire); tarjeta destacada de
  avatar + "Escanear INE" como primer paso visual; errores de validación por campo que aparecen
  junto al input (antes era un solo `toast` genérico) y se quitan solos en cuanto se corrige el
  campo; aviso breve cuando la INE autocompletó datos; animaciones de entrada escalonadas por
  sección (`animate-in fade-in slide-in-from-bottom-1`, con `delay-75/100/150/200` — ya estaban
  disponibles vía `tailwindcss-animate`, que ya estaba instalado y en uso en el resto de la app, así
  que no se agregó ninguna dependencia nueva) y retroalimentación táctil (`active:scale-[0.98]`) en
  los botones. Cero cambios en validaciones, llamadas a `clienteService`/`evidenciaService`, ni en
  el estado/props del componente — todo lo agregado son clases de Tailwind y dos componentes locales
  de puro layout (`Section`, `Field`), sin tocar `src/components/ui/*`.
- **Fase 2 — `src/modules/clients/ClientDetailDialog.tsx` (expediente del cliente).** A diferencia
  de Fase 1, este archivo sí es enteramente el de la otra herramienta (2 columnas, tarjeta de
  avatar, tres indicadores de relación — vehículos/facturación/ficha territorial —, tarjeta de
  datos del padrón y pestañas de Vehículos/Evidencias/Pagos con datos en vivo). El rediseño fue
  puramente visual sobre esa base: las tres tarjetas apiladas de indicadores (vehículos, facturación,
  ficha territorial) se agruparon en **una sola tarjeta con divisores** (`divide-y divide-border`)
  en vez de tres cajas independientes, para que la columna izquierda se sienta como un panel único
  en vez de una pila de tarjetas repetidas — mismo criterio "lista agrupada" que usa Ajustes en
  iOS/macOS. Se agregaron animaciones de entrada escalonadas en ambas columnas y en el bloque de
  pestañas, más un fade-in en el contenido de cada pestaña al cambiar (Radix desmonta y vuelve a
  montar `TabsContent` igual que hace `DialogContent`, así que las clases estáticas de animación se
  repiten solas en cada cambio de pestaña, sin necesitar estado ni JS extra) y retroalimentación
  táctil en los botones de acción. Ningún campo, suscripción a Firestore (vehículos/pagos/GPS),
  cálculo (edad, cuota mensual acumulada) ni botón se quitó — los dos botones "Editar" (barra
  superior y pie) y el botón "Eliminar" (condicionado a `onEliminar`) se dejaron ambos tal cual
  estaban, solo con la animación de presión agregada.
- **Verificación.** Antes de tocar nada se trajo el árbol de archivos real del usuario (`git log`
  mostraba commits de la otra herramienta que este entorno no pudo clonar directo de GitHub por
  falta de credenciales, así que se usó el puente al equipo del usuario para copiar el proyecto tal
  cual está en disco). `package.json` no tiene ninguna dependencia nueva de por medio. Ambos
  archivos se probaron con `tsc -b && vite build` y `oxlint` contra el árbol real completo (no
  contra una copia vieja) — build limpio, sin advertencias nuevas de lint más allá del mismo patrón
  `set-state-in-effect` que ya usan todos los demás formularios de la app (es el patrón establecido
  para resetear el formulario al abrir un diálogo, no algo que este paso haya introducido).

**Pendiente, fuera de alcance de este paso:**
- Ningún otro módulo (Finanzas, Mantenimiento, Mapa, Reportes, Vehículos, layout/sidebar) se tocó
  ni se revisó a fondo — quedan fuera del alcance que pidió el usuario para este paso.
- ~~El expediente tiene dos botones "Editar cliente" visibles al mismo tiempo.~~ **Resuelto en la
  fase 5 del overhaul** (§9.18): quedó uno solo, en el pie, y además se reparó — el de arriba abría
  el formulario sobre un cliente que ya no era el seleccionado.

**Continuación — ajustes pedidos por el usuario ya viendo la app corriendo:**

- **Tarjetas KPI de `ClientsPage.tsx` con toggle.** Antes, dar click en una tarjeta ya activa
  (ej. "Activos") no hacía nada — el filtro se quedaba fijo. Los 5 `onClick` (Activos, Particulares,
  Flotillas/Emp., Con Autos, Inactivos) ahora usan la forma funcional de `setState` para alternar:
  `setFiltroEstatus((prev) => (prev === "Activo" ? "Todos" : "Activo"))`, y así con cada uno. La
  tarjeta "Total" no necesitó cambio — ya limpiaba los 3 filtros a la vez, que es justo el estado
  "todo desactivado". El estilo activo/inactivo de cada tarjeta no cambió, sigue derivándose del
  mismo estado que ahora alterna solo.
- **Foto de perfil sin depender de la INE (`ClientFormDialog.tsx` + `IneScanButton.tsx`).** El
  usuario pidió una forma aparte de poner foto para cuando no se pueda leer la INE. Se agregó un
  botón secundario "O sube una foto" (ghost, bajo "Escanear INE") que abre el selector de archivos
  nativo del navegador y recorta la imagen elegida al cuadrado central, comprimiéndola con
  `<canvas>` al mismo tamaño de salida que ya usa el recorte de rostro de la INE (320×320, JPEG
  0.85 — ver `recortarRostro` en `ineOcrService.ts`) para que se vea igual de nítida/ligera sin
  necesitar detección de rostro (sería una llamada a Cloud Vision innecesaria). Mismo mecanismo de
  guardado que ya usaba la INE: inmediato vía `setFotoPerfilCliente` si el cliente ya tiene id,
  diferido a después de `crearCliente` si es alta nueva (nuevo estado
  `fotoManualParaGuardarAlCrear`, mismo patrón que `ineParaGuardarAlCrear` pero solo para el avatar
  — aquí no hay "foto completa" que guardar como evidencia). Escanear INE y subir a mano se pisan
  entre sí (lo último que se use gana) para que nunca queden dos fotos "pendientes de guardar" a la
  vez. `IneScanButton.tsx` solo cambió su clase de texto (`whitespace-normal` en vez del `nowrap`
  por default de `Button`) para que su etiqueta larga pueda partirse en dos líneas en la columna
  angosta — su lógica interna no se tocó.
- **Diálogo en 2 columnas para no tener que escrolear.** El bloque de avatar+INE+subir-foto se sacó
  del apilado vertical y pasó a ser una columna izquierda angosta (`grid sm:grid-cols-[200px_1fr]`,
  mismo patrón que ya usa `ClientDetailDialog.tsx`), dejando la columna derecha solo para los 4
  `Section` de campos. El diálogo se ensanchó de `sm:max-w-2xl` a `sm:max-w-3xl` para que la columna
  derecha no quedara apretada. También se redujo el espaciado entre secciones de `space-y-7` a
  `space-y-5`. Ningún campo, validación ni sección se quitó — es la misma información, solo
  reacomodada para que la mayoría de los casos (sobre todo alta de un Particular, sin editar) quepa
  sin scroll en una ventana de tamaño normal.
- **Segunda pasada de reorganización — "que se pueda hacer cómodamente el registro".** Ya viendo la
  columna de 200px funcionando en vivo, el usuario pidió acomodarla mejor y mandó de referencia una
  captura de una app de "Expediente de Beneficiario" (censo político/social, tema morado). Igual que
  con la referencia de `ClientDetailDialog.tsx` **no se copiaron** sus campos (Sección, Casilla,
  Clave de Elector, Nivel de Simpatía no aplican a KOTAN), su morado ni su nombre "Expediente" — solo
  el patrón de acomodo cómodo: una franja superior ancha para la identidad en vez de una columna
  angosta, campos cortos agrupados en la misma fila, y una zona de subir foto bien visible y separada
  en vez de un botón chico. Cambios concretos en `ClientFormDialog.tsx`:
  - La columna de 200px (avatar + Escanear INE + "O sube una foto" apilados) se reemplazó por una
    franja horizontal de ancho completo arriba del formulario: avatar + texto a la izquierda,
    "Escanear INE (autocompletar)" a la derecha en un contenedor de `sm:w-72` — ya le cabe la
    etiqueta en una sola línea, sin partirse en dos como en la columna angosta.
  - "O sube una foto" dejó de ser un botón chico de texto: ahora es su propia zona con borde
    punteado, ícono, botón "Elegir foto" y un texto de estado ("No se eligió ninguna foto" / "Ya se
    guardó una foto de perfil"), ubicada aparte, debajo de todos los campos — más visible y más
    "por aparte" (como pidió el usuario originalmente) que antes. Misma lógica de siempre
    (`manejarFotoManual`, sin cambios) — solo se movió y se le dio más presencia visual.
  - La sección "Identificación" (RFC, CURP, Fecha de nacimiento) pasó de 2 columnas con un `calc()`
    para la fecha, a una fila pareja de 3 columnas (`Section` ahora acepta un prop opcional
    `cols={3}`, sigue siendo 2 por default en las demás secciones). "Tipo de cliente" ocupa el ancho
    completo cuando no hay "Estatus" a su lado (alta nueva), para no dejar una fila a la mitad vacía.
  - El diálogo pasó de `space-y-5` a `space-y-6` entre bloques principales — un poco más de aire,
    a tono con "cómodo".
  - Cero cambios de datos, validaciones o lógica de guardado — es el mismo formulario, solo con la
    identidad y la foto manual reacomodadas.
- Verificado igual que el resto de esta sección: `tsc -b && vite build` + `oxlint` limpios contra
  el árbol real, sin advertencias nuevas.

### 9.12 Rediseño del Login — inspirado en la marca real de KOTAN (Paso 13)

**Pedido del usuario:** el login se veía "aburrido, sin gracia". Mandó de referencia el código de un
bloque de login de otra librería (panel oscuro con íconos de stack de desarrollo — JS/TS/React/
HTML5/CSS3/Tailwind/Next/Figma/Git — orbitando en círculo alrededor de un efecto "ripple", más un
formulario a la derecha) y pidió apoyarse en la página oficial de KOTAN (kotan.mx) para inspirar el
resultado, ya que la empresa es de GPS/seguridad vehicular.

**Qué se tomó de la referencia y qué no:** igual que con la referencia de "Expediente de
Beneficiario" (secciones 9.10/9.11) — **no se copió** el código ni los íconos de la referencia (son
de un stack de desarrollo web, no tienen nada que ver con GPS/flotillas) ni su copy en inglés. Se
tomó solo el patrón visual: panel dividido, lado izquierdo oscuro con algo animado orbitando un
centro, lado derecho con el formulario de siempre.

**Qué se tomó de kotan.mx (investigado antes de tocar código):** su eslogan real, **"¡Localiza tus
unidades en todo momento!"**, ahora es el titular del panel izquierdo. Sus servicios reales (rastreo
satelital, geocercas, corte de motor remoto, reportes de flotilla, alertas) están redactados con
palabras propias como "chips" debajo del titular — no se copió el texto de marketing de su página,
solo los hechos (qué servicios ofrecen). Su paleta (negro/blanco/verde) ya coincidía con el rebrand
verde que ya tenía la app (`#00C04B`).

- **`src/modules/auth/Login.tsx`.** El `return` final se dividió en `grid lg:grid-cols-2`:
  - **Panel izquierdo** (`hidden lg:flex` — no aparece en pantallas angostas, así el celular seguía
    viendo exactamente el mismo formulario centrado de siempre, sin ningún riesgo ahí): fondo casi
    negro con una cuadrícula sutil tipo mapa, un "radar" (anillos + barrido con `conic-gradient`
    rotando + un anillo con `animate-ping` nativo de Tailwind) alrededor de un escudo central que
    reusa la forma/colores del logo real de KOTAN, con 6 íconos de lucide-react orbitando (
    `SatelliteDish`, `MapPin`, `Truck`, `Route`, `Radio`, `Navigation2` — todos ya venían con el
    proyecto, cero íconos nuevos que instalar) usando el truco clásico de CSS puro
    `rotate() translateX(var(--radio)) rotate(inverso)` para que giren sin inclinarse, con
    `animation-delay` negativos para repartirlos parejo en el círculo sin necesitar JS. Las
    `@keyframes` viven en un `<style>` inline dentro del propio archivo (nombres únicos con
    prefijo `kotan-`) — no se tocó `tailwind.config.js` ni `index.css`, es autocontenido en un solo
    archivo.
  - **Panel derecho:** el mismo `Card` con el mismo formulario de siempre (Correo/Contraseña,
    mismo `handleSubmit`, mismo `login()` de `AuthContext`) — ni un campo, validación ni línea de
    lógica de autenticación se tocó, solo se movió dentro de la nueva mitad derecha de la pantalla.
  - **No se agregó** el botón "Login with Google" que sí tenía la referencia — Firebase Auth de
    KOTAN no tiene ese proveedor configurado todavía, y un botón que se ve pero no funciona sería
    peor que no tenerlo. Si en algún momento se quiere de verdad, hace falta habilitarlo primero en
    Firebase Console → Authentication → Sign-in method.
  - La pantalla de "Cuenta sin acceso" (cuando el login de Firebase funciona pero el perfil de
    Firestore no está activo) **no se tocó** — sigue siendo la tarjeta simple de siempre, a
    propósito, para no ampliar el alcance de este cambio.
- **Verificación visual real, no solo build/lint** (a diferencia de los diálogos de Clientes, el
  Login NO está detrás de `ProtectedRoute`, así que si se puede renderizar de verdad en el sandbox):
  se corrió `vite build` + `vite preview` y se tomó una captura real con Playwright en
  `http://localhost:4174/login`, en escritorio (1440px, se ve el panel dividido completo) y en
  móvil (390px, se confirma que el panel izquierdo desaparece y el formulario se ve igual que
  antes). Cero `pageerror` en consola. `tsc -b`, `vite build` y `oxlint` limpios (`oxlint` no marcó
  ni el warning de costumbre — este archivo no tiene ningún `useEffect`).
- Cero dependencias nuevas — todo con `lucide-react` (ya instalado) y CSS/Tailwind puro.

**Ajuste posterior — unificar el panel del formulario con el panel del radar (mismo día).** El
usuario vio la primera versión (radar oscuro a la izquierda, tarjeta blanca de siempre a la
derecha) y pidió que "la parte blanca también se integre" y que el conjunto se pareciera más a la
plantilla de referencia (que era oscura de punta a punta, sin costura entre las dos mitades).

- **Hallazgo clave: `index.css` ya traía un bloque `.dark { ... }` completo** desde el scaffold
  original de shadcn — con los mismos tonos verdes de KOTAN ya afinados para modo oscuro
  (`--border`/`--input`/`--ring`/`--success` con el comentario "Color Verde KOTAN Oficial"), pero
  sin usarse en ningún lado de la app (`darkMode: ["class"]` está en `tailwind.config.js`, activo
  pero inerte). En vez de sobreescribir colores a mano en cada `Input`/`Label`/`Button`, se agregó
  la clase `dark` al `<div>` raíz de las dos vistas de `Login.tsx` (la de login normal y la de
  "Cuenta sin acceso") — eso solo activa las variables CSS oscuras para ese subárbol (no afecta al
  resto de la app, que sigue en modo claro) y automáticamente: `Card` usa `bg-card`/
  `text-card-foreground` oscuros, `Input`/`Label` heredan texto claro y borde verde oscuro vía el
  `border-border` global, `Button` usa un `--primary` casi blanco con texto oscuro (buen contraste
  sobre la tarjeta), y el ícono de "Cuenta sin acceso" (`bg-destructive`) también se ve bien. Cero
  clases de color escritas a mano campo por campo.
- El panel del radar y el panel del formulario ahora comparten literalmente el mismo
  `bg-background` (heredado del contenedor `dark`, ya no un `bg-[#0a0f0c]` a mano de un lado y
  `bg-muted/30` del otro) — por eso ya no se nota ninguna costura entre las dos mitades.
- Se agregó un resplandor verde muy sutil (`radial-gradient` centrado al 50%/35% del contenedor
  completo, `position: absolute`, `pointer-events-none`) que cruza por debajo de las dos mitades,
  para que se sienta una sola composición y no dos rectángulos pegados.
- La tarjeta del formulario pasó de `Card` plano a `bg-white/[0.04] shadow-2xl backdrop-blur-xl`
  (efecto "vidrio esmerilado") — el borde ya no se sobreescribe, sigue viniendo del
  `border-border` global (que en modo oscuro ya es un verde KOTAN tenue).
- Los círculos del escudo central y de los íconos que orbitan pasaron de un gris fijo
  (`bg-[#121212]`) a `bg-card` — mismo tono que ya usa el resto del sistema de diseño en oscuro,
  en vez de un color inventado aparte.
- **Cambio de alcance respecto a la primera pasada:** antes, en pantallas angostas (celular) el
  formulario se quedaba en modo claro (`bg-muted/30`) porque el panel del radar se ocultaba
  completo. Ahora el fondo oscuro aplica en todos los tamaños (`dark`/`bg-background` en el
  contenedor raíz, sin condicionar a `lg:`) — el panel decorativo del radar sigue oculto en móvil
  (sería ilegible tan comprimido), pero el formulario ya se ve oscuro/cohesivo también ahí,
  verificado con la misma captura de Playwright a 390px.
- Verificado igual que el resto: `tsc -b && vite build` + `oxlint` limpios, captura real de
  Playwright en escritorio y móvil antes de sincronizar. Cero dependencias nuevas.

### 9.13 Modo oscuro (modo noche) para toda la app — toggle persistente (Paso 14)

El usuario pidió llevar el modo oscuro que ya se había activado solo en `Login.tsx` (ver 9.12) a
**toda la aplicación**, con la posibilidad de alternar entre claro y oscuro (no solo forzarlo).

- **Auditoría previa antes de tocar nada:** se revisó todo `src/` buscando colores escritos a mano
  que pudieran no adaptarse a un fondo oscuro (`bg-white`, `bg-gray-*`, `text-gray-*`,
  `border-gray-*`, hex sueltos, `style={{...}}`, alguna librería de gráficas). **Resultado: cero
  hallazgos que corregir.** Todo el proyecto — incluido lo que reconstruyó la otra herramienta en
  sesión 9 (ClientsPage, VehiclesPage, FinancePage, Sidebar, Navbar, etc.) — ya usaba consistentemente
  los tokens de color (`bg-background`, `text-foreground`, `bg-card`, `border-border`, etc.) o tintes
  de opacidad sobre colores saturados (`bg-emerald-500/10`, `bg-amber-500/10`, con `dark:` ya
  preparado en varios casos, ej. `text-amber-900 dark:text-amber-200` en los avisos de
  GpsStatusDialog e InventoryIntakePage) — nada de eso se rompe en oscuro. La única excepción
  deliberada, fuera de alcance: el popup de información del mapa en `FleetMapPage.tsx` usa estilos
  inline propios (`color:#666`, etc.) para su ventana emergente de Google Maps — es un mini-recuadro
  autónomo que se lee bien encima del mapa en cualquier tema, y cambiarlo implicaría meterse con el
  estilo del mapa mismo (fuera del pedido de esta sesión).
- **`src/context/ThemeContext.tsx` (nuevo):** `ThemeProvider` + hook `useTema()`, mismo patrón que
  `AuthContext.tsx` (`createContext` + `useContext` con `throw` si se usa fuera del Provider). Guarda
  la preferencia en `localStorage` (clave `kotan-tema`, valores `"claro"`/`"oscuro"`) y, si no hay
  nada guardado todavía, usa `window.matchMedia("(prefers-color-scheme: dark)")` como default. Un
  único `useEffect` aplica la clase `dark` en **`document.documentElement`** (el `<html>`, no un
  `<div>` interno) cada vez que cambia el tema.
  - **Por qué en `<html>` y no en un wrapper:** Dialog/Select/DropdownMenu/Sheet (Radix) se montan
    como portales directo en `<body>`, fuera del árbol de React de la app — si la clase `dark` se
    pusiera en un `<div>` envolvente en vez de en la raíz del documento, esos menús/diálogos/selects
    se hubieran quedado siempre en modo claro sin importar el tema elegido. **Recordar esto para
    cualquier feature futura que dependa de una clase en el elemento raíz.**
- **`index.html`:** se agregó un `<script>` inline chiquito, ANTES de cualquier hoja de estilos, que
  lee `localStorage.getItem("kotan-tema")` y aplica la clase `dark` en `<html>` antes de que React
  monte — sin esto, alguien con preferencia oscura vería un parpadeo blanco al cargar la página antes
  de que el `useEffect` de React alcance a aplicar la clase. Misma clave que `ThemeContext.tsx`
  (`kotan-tema`) — si se cambia una, hay que cambiar la otra.
- **`src/components/layout/ThemeToggle.tsx` (nuevo):** botón de ícono (`Sun`/`Moon` de
  `lucide-react`, ya instalado) que llama a `alternarTema()`. Vive en `Navbar.tsx`, junto al
  `LiveClock` — el `<header>` de `Navbar` se renderiza igual en escritorio y en móvil (no tiene
  ninguna clase `hidden`/`md:` en sí mismo), así que un solo botón cubre ambas pantallas sin
  duplicar nada en `MobileBottomNav.tsx` ni en el Sidebar.
- **`src/components/ui/sonner.tsx`:** el `<Toaster />` (usado una sola vez, en `App.tsx`) tenía
  `theme="light"` fijo — ahora lee `useTema()` y pasa `theme={tema === "oscuro" ? "dark" : "light"}`,
  para que los toasts de éxito/error combinen con el tema activo en vez de quedarse siempre claros.
- **`src/App.tsx`:** todo el árbol se envolvió en `<ThemeProvider>` (fuera de `BrowserRouter`, como
  ancestro de todo, incluida `<Toaster />`).
- **Verificación visual real de páginas protegidas — técnica nueva para este proyecto.** Todo lo
  protegido por `ProtectedRoute` normalmente solo se puede verificar con build/lint/revisión manual
  en este sandbox, porque no hay salida de red hacia Firebase y `ProtectedRoute` redirige a `/login`
  sin sesión real. Para esta vez sí se necesitaba ver Dashboard/Clientes/Vehículos/Finanzas de
  verdad, así que se hizo lo siguiente, **solo de forma local y temporal, nunca sincronizado**:
  1. Se reemplazó momentáneamente `src/context/AuthContext.tsx` por una versión que entrega un
     usuario ADMIN activo de mentiras (sin tocar `ProtectedRoute.tsx` — con `rol: "ADMIN"` y
     `activo: true` ya se pasan todos los gates de módulo por defecto, ver
     `MODULOS_POR_DEFECTO_ROL` en `src/types/common.ts`).
  2. Se corrió `vite build` + `vite preview` + una captura real con Playwright navegando a
     `/`, `/clientes`, `/vehiculos` y `/finanzas`, alternando el tema con un click real sobre el
     botón nuevo (no solo inyectando la clase por script) — así también quedó probado que el botón
     funciona de punta a punta.
  3. **Inmediatamente después**, se restauró `AuthContext.tsx` a su contenido exacto original (se
     verificó línea por línea contra lo leído antes de tocarlo) y se volvió a correr
     `tsc -b && vite build` + `oxlint` limpios para confirmar que el repo real quedó igual que antes
     del mock. El archivo mock **nunca se envió ni se sincronizó** a la máquina del usuario.
  - Resultado de las capturas: Sidebar, Navbar, tarjetas KPI de colores (Clientes/Vehículos),
    tablas, badges de estatus, pestañas de Finanzas y el fondo compartido se ven correctos en
    oscuro tanto en escritorio (1440px) como en móvil (390px), sin ningún ajuste adicional de color
    — confirma que la auditoría previa (primer punto de esta sección) fue acertada. Cero
    `pageerror` en consola (solo los `@firebase/firestore: Could not reach Cloud Firestore backend`
    esperados de siempre, por la falta de red hacia Firebase en este sandbox).
  - **Patrón nuevo a reusar en el futuro:** para verificar visualmente una vista protegida sin
    depender de una sesión real de Firebase, se puede mockear `AuthContext.tsx` de forma temporal y
    local (nunca sincronizada) con un usuario ADMIN activo, tomar las capturas necesarias, y
    restaurar el archivo real antes de sincronizar cualquier otra cosa. Siempre verificar el
    restore línea por línea antes de continuar.
- `tsc -b`, `vite build` y `oxlint` limpios en el repo real (el único warning nuevo es
  `react(only-export-components)` en `ThemeContext.tsx`, exactamente la misma categoría de warning
  que ya tiene `AuthContext.tsx` desde siempre por exportar Provider + hook del mismo archivo — no
  es un problema nuevo). Cero dependencias nuevas — todo con `lucide-react` (ya instalado) y la
  infraestructura de `.dark` que ya existía en `index.css` desde el Paso 13.

### 9.14 Overhaul — FASE 1: Fundaciones (Paso 15)

Primera fase del plan de overhaul que salió de la auditoría completa del 2026-08-30 (92 archivos,
13 frentes). El criterio de orden es: **funcionalidad → estabilidad → UX → rendimiento → UI →
animaciones → detalles**, así que esta fase solo toca lo que hoy sangra: seguridad, integridad de
datos y el modelo de lectura de Firestore. Cero cambios visuales.

**1. Claves de Google fuera del código (5 archivos).** El patrón
`import.meta.env.VITE_X || "AIzaSy..."` estaba en `lib/firebase.ts`, `lib/googleMaps.ts`,
`geocodingService.ts`, `plateOcrService.ts` e `ineOcrService.ts`, y el valor literal terminaba
dentro de `dist/`, que es justo lo que `firebase.json` publica. Matiz que importa: la clave **de
Firebase** es pública por diseño y no era el problema; la de **Google Maps Platform / Cloud
Vision** sí, porque son APIs facturadas por llamada (Geocoding ~$5 USD/1000, Vision ~$1.50–3.50
USD/1000) contra la tarjeta de KOTAN.
- Efecto secundario que el respaldo causaba y nadie había notado: los cinco avisos
  `if (!apiKey)` eran **inalcanzables**, porque el `||` garantizaba que nunca faltara la clave.
  Ahora sí se disparan.
- El aviso de `lib/firebase.ts` pasó de `console.warn` solo en DEV a `console.error` en cualquier
  entorno, y menciona explícitamente los dos lugares donde puede faltar: el `.env` local y los
  *secrets* del repositorio en GitHub.
- Verificado: `grep AIzaSy` da **0 en `src/` y 0 en el bundle compilado**.
- **Requisito operativo nuevo:** `.github/workflows/deploy.yml` ya inyecta las 7 variables desde
  `secrets.*`. Si esos secrets no están configurados en GitHub, el sitio de GitHub Pages dejará de
  funcionar en el siguiente push (antes "funcionaba" gracias al respaldo quemado). Hay que
  confirmarlos en Settings → Secrets and variables → Actions.

**2. Caché persistente de Firestore.** `initializeFirestore` no declaraba `localCache`, así que el
SDK usaba caché **en memoria**: cada F5 volvía a descargar (y a facturar) todas las colecciones.
Ahora usa `persistentLocalCache({ tabManager: persistentMultipleTabManager() })` — IndexedDB, con
soporte de varias pestañas abiertas a la vez. Si IndexedDB no está disponible (incógnito,
navegador viejo) el SDK avisa y sigue con caché en memoria: se pierde la optimización, nunca los
datos. **Costo:** el bundle creció de 1,984 KB a 2,058 KB (+74 KB) por la capa de persistencia —
se recupera con creces en la fase 9 al partir el bundle (`xlsx` + `jspdf` son ~1.2 MB del total).

**3. `strict` de TypeScript activado.** `tsconfig.app.json` declaraba `noUnusedLocals` y compañía
pero no `strict`. Se activó y **compila con 0 errores** — el código ya estaba escrito con ese
rigor, solo faltaba exigirlo. A partir de ahora cualquier `null`/`undefined` mal manejado se
detiene en el build.

**4. `firestore.rules` reescrito.** Era el hallazgo crítico #1 de la auditoría.

- **El agujero:** `/vehiculos` tenía `allow write: if isStaff()`, e `isStaff()` incluye a
  `TECNICO`. Como `cuotaMensual` y `fechaInicioCobro` viven en el documento del vehículo y son los
  únicos insumos de `utils/facturacion.ts`, cualquier técnico podía —desde la consola del
  navegador— poner la cartera vencida completa en $0, o borrar unidades. El comentario de la regla
  decía que la intención era permitirle solo `gpsId`/`estatus`/`kilometrajeActual`; la regla no
  implementaba esa intención. **Ahora sí**, con
  `diff(resource.data).affectedKeys().hasOnly([...])`.
- **`create`/`update`/`delete` separados** en todas las colecciones (antes todo era `allow write`,
  que agrupa las tres).
- **Validación de contenido**, que antes no existía en ninguna regla (ninguna miraba
  `request.resource.data`): tipos, rangos y enums para vehículos, clientes, pagos, GPS,
  mantenimientos y usuarios. Cierra los casos alcanzables que documentó la auditoría:
  `cuotaMensual: "gratis"` propagando `NaN` a toda la cartera, `monto: -50000`, un vehículo `{}`
  sin campos, y —importante— un `rol` inválido en `/usuarios`, que hacía que `modulosDeUsuario()`
  devolviera `undefined` y `ProtectedRoute` reventara con **pantalla en blanco permanente** para
  esa persona, sin forma de recuperarse desde la interfaz.
- **Criterio de validación, deliberado:** estricto al **crear**, solo lo crítico al **actualizar**.
  Si se validara el documento completo en cada update, cualquier registro viejo con un campo fuera
  de forma quedaría congelado para siempre — un técnico no podría ni instalarle un GPS. Se probó
  explícitamente con un vehículo con `anio: 0` (posible por el bug de `Number("")` documentado en
  la auditoría).
- **Bitácora inmutable:** `historial_gps_traspasos` pasó de `update, delete: if isAdmin()` a
  `if false`. Una bitácora que el interesado puede reescribir no sirve como evidencia. Verificado
  en el código antes de cerrarla: la app **solo crea** eventos (`tx.set`/`addDoc` en
  `gpsService.ts` y `vehiculoService.ts`), nunca los edita ni los borra.
- **Borrado de perfiles de usuario cerrado** (`allow delete: if false`): no existe en la UI (solo
  desactivar) y borrar el perfil dejaría una identidad en Auth sin forma de gestionarla.

**Dos restricciones que se revirtieron a propósito, y por qué.** El primer borrador restringía el
borrado de `dispositivos_gps` y de `mantenimientos` a oficina. **Eso habría roto a los técnicos:**
"Inventario GPS" y "Mantenimientos" son justo sus dos módulos por defecto
(`MODULOS_POR_DEFECTO_ROL` en `types/common.ts`) y los botones de eliminar viven en
`InventoryIntakePage` y `MaintenancePage`. Al verificarlo salió un dato que conviene recordar
para cualquier cambio futuro de permisos:

> **Ninguna página de la app filtra acciones por rol.** El único gate por rol en todo el proyecto
> es `/usuarios` (`allowedRoles={["ADMIN"]}` en `App.tsx:95`). Quien tiene el módulo ve **todos**
> sus botones, incluido el de eliminar. Así que endurecer una regla sin ocultar el botón
> correspondiente produce un "permiso denegado" en un botón visible — peor experiencia que el
> problema que se quería resolver.

El borrado de `/vehiculos` sí se restringió a oficina (es parte del agujero crítico, y los
técnicos no tienen ese módulo por defecto).

**Verificación.** `tsc -b` con `strict`, `vite build` y `oxlint` limpios; captura real de
Playwright confirmando que la app arranca sin errores de página con la caché persistente activa.

**Las reglas SE PUBLICARON** el 2026-08-30 a la 1:41 p.m. (versión activa en el historial de la
consola; la anterior queda a un clic para revertir). Antes de publicar se cargaron en el editor
por portapapeles —no tecleadas— para conservar comentarios y acentos: 288 líneas, 42 llaves
balanceadas, 13,270 caracteres, idéntico al archivo del repo.

**Verificación en la Zona de pruebas de la consola (evaluador real de Firestore):**
- ✅ **Lectura sin sesión → RECHAZADA.** El panel de evaluación recorrió `isSignedIn()` →
  `hasRole(...)`, lo que confirma que las reglas compilan y evalúan de verdad.
- ✅ **LA PRUEBA QUE MOTIVÓ TODA LA FASE: un TECNICO intentando cambiar `cuotaMensual` de un
  vehículo → "Se rechazó la operación de escritura simulada".** El agujero crítico está cerrado,
  confirmado contra el motor real y no por inferencia. Para poder correrla se crearon dos
  documentos temporales (`/usuarios/zzz-QA-TEMPORAL-tecnico` y
  `/vehiculos/zzz-QA-TEMPORAL-vehiculo`) y **se borraron ambos al terminar** — la base quedó
  exactamente como estaba.
- **Tropiezo que vale documentar:** las simulaciones autenticadas fallaban con "error desconocido"
  hasta recargar la página. La causa real, leída en la consola del navegador, era
  `BatchGetDocuments failed: Request had invalid authentication credentials` — la sesión de la
  consola de Firebase pierde su token OAuth y deja de poder resolver el `get()` de
  `/usuarios/{uid}`. No tiene relación con las reglas y afectaría igual a las anteriores.
  **Si vuelve a pasar: recargar la página de Reglas y reintentar.**
- **Lo que NO se pudo verificar aquí:** las reglas no se probaron contra el emulador de Firestore.
  Se instaló `firebase-tools` y se escribió una batería de 45 pruebas con
  `@firebase/rules-unit-testing` (técnico no cambia cuota, técnico sí instala GPS, vehículo viejo
  irregular no queda congelado, bitácora inmutable, cuenta desactivada sin acceso, etc.), pero la
  descarga del emulador (`storage.googleapis.com`) está bloqueada por la red del sandbox. En su
  lugar se hizo una **traza estática exhaustiva**: se enumeraron las 41 escrituras a Firestore de
  toda la app y se verificó cada una contra las reglas nuevas, incluyendo los valores exactos de
  cada enum (ahí se detectó y corrigió un error propio: se había incluido `CANCELADO` en
  mantenimientos, estado que `EstatusMantenimiento` no tiene).

**Lo que queda fuera del alcance de esta fase, a propósito:** poner `limit` a las suscripciones.
La auditoría lo listaba aquí, pero un `limit` a ciegas cambia la semántica (el Dashboard contaría
mal), y hacerlo bien exige consultas por cliente/estatus con sus **índices compuestos** — sin
declararlos, esas consultas fallan en producción aunque funcionen en desarrollo. Va con la fase 2,
junto con la reestructuración de las fotos.

**Roles asignados (mismo día).** Hasta este punto las tres cuentas de Auth eran **ADMIN**, así que
el modelo de dos capas nunca se había ejercido de verdad y el hueco de `/vehiculos` no afectaba a
nadie todavía. Se repartieron los roles que faltaban:

| Cuenta | Antes | Ahora | Nota |
|---|---|---|---|
| `proland@gmail.com` (Rodrigo) | ADMIN | **ADMIN** | Sin cambios |
| `jose@kotan.com` (Jose Gordillo) | ADMIN | **OPERADOR_CABINA** | Conserva sus módulos: coinciden con el default del rol |
| `carlos@kotan.com` (Carlos Antonio) | ADMIN | **TECNICO** | Se **borró** su `modulosPermitidos` para que caiga en el default del rol |

Sobre lo último: en vez de editar el arreglo a mano se eliminó el campo, porque
`modulosDeUsuario()` (`utils/permisos.ts:10`) ya cae a `MODULOS_POR_DEFECTO_ROL[rol]` cuando no
existe — para TECNICO eso es `["inventario", "mantenimientos"]`. Así el menú que ve Carlos coincide
con lo que las reglas le permiten escribir, y no se topa con "permiso denegado" en un botón
visible (ver el recuadro de arriba sobre que ninguna página filtra acciones por rol).

**El reparto de personas es reversible en segundos** desde el módulo Usuarios de la app (Editar →
Rol + casillas de módulos), que es justo para lo que existe.

---

## 9.15 · Overhaul FASE 2 — El modelo de datos (Paso 16)

> **Estado: TODO PUBLICADO** (2026-08-30). Reglas de Firestore a las **3:21 p.m.**, las 6
> exenciones de índice, y las reglas de Storage — estas últimas destaparon un hallazgo grave que se
> detalla al final de esta sección. El código igual quedó escrito para funcionar **antes y después**
> de la publicación (ver "Degradación deliberada"), así que el camino alterno sigue ahí como red.

### El problema, medido

Todo lo de esta fase sale de un mismo patrón: **imágenes grandes viviendo dentro de los documentos
que las listas descargan enteros.**

| Dónde | Qué guardaba | Cuánto pesa (medido) | Para pintar |
|---|---|---|---|
| `clientes/{id}.fotoPerfilDataUrl` | recorte del rostro 320×320 q85 | 46 KB – 98 KB de base64 | un avatar de **36 px** |
| `clientes/{id}/evidencias/{id}.dataUrl` | la foto completa | hasta 933 KB de base64 | un cuadro de **64 px** |

`subscribeClientes()` es un `onSnapshot` sobre **toda** la colección ordenada por nombre: no hay
paginación en la consulta. Con 1,500 clientes eso son **70–148 MB** bajados cada vez que se
sincroniza la lista, para pintar avatares de 36 píxeles. Un expediente con seis evidencias bajaba
hasta 5.6 MB para pintar seis cuadritos.

### La forma nueva

```
clientes/{id}                        ← miniatura 96×96 (~4 KB) + tieneFoto: bool
clientes/{id}/perfil/foto            ← el recorte completo 320×320        [reglas: oficina]
clientes/{id}/evidencias/{eid}       ← miniatura 192×192 (~10 KB) + metadatos
clientes/{id}/evidencias/{eid}/original/imagen   ← la imagen completa     [reglas: oficina]
vehiculos|mantenimientos/{id}/evidencias/{eid}/original/imagen            [reglas: staff]
```

La miniatura del avatar se queda **a propósito** en el documento padre: traerla de la subcolección
costaría una lectura de Firestore **por fila** de la tabla, que es peor que el problema que
resuelve. Lo que sí sale del padre es el recorte de 320 px — y con eso el dato sensible (el rostro
sacado de la INE) queda restringido a oficina, mientras el documento que sí leen los técnicos
conserva solo la miniatura.

Resultado medido en navegador, con la peor imagen posible (ruido puro, entropía máxima):
**148 MB → 6.4 MB** para 1,500 clientes; la miniatura de una evidencia es **152× más ligera** que
su original.

### El bug de los bytes (por qué el margen no era "amplio")

`imageCompression.ts` medía el presupuesto con `base64.length * 3 / 4`, es decir en **bytes
decodificados**. Firestore no guarda la imagen binaria: guarda **el string base64**, que infla 4/3.
El presupuesto de 700,000 "bytes" eran en realidad **933,336 bytes dentro del documento — el 89%
del límite de 1,048,576**, no el margen amplio que decía el comentario. Peor: cuando el bucle
agotaba sus intentos, **devolvía la imagen igual**, y el error salía después como un fallo críptico
de Firestore al escribir.

Ahora el presupuesto se mide sobre la longitud del base64 (700,000 base64 ≈ 525 KB de imagen real,
~33% de margen), `CompressedImage` expone `bytes` (real) y `bytesBase64` (el que importa), y si tras
8 intentos la imagen sigue sin caber **se falla aquí**, con un mensaje accionable.

### Degradación deliberada (por qué nada se rompe si aún no se publican las reglas)

Las reglas de Firestore **no se heredan** a las subcolecciones: sin publicar los bloques nuevos,
escribir en `perfil/foto` o en `evidencias/{id}/original/imagen` da `permission-denied`. En vez de
dejar que eso reviente un flujo que la gente usa a diario, `setFotoPerfilCliente()` y
`guardarEvidencia()` intentan la escritura nueva **en un batch** (atómica: nunca queda un
`tieneFoto: true` sin foto) y, si el error es exactamente `permission-denied`, **guardan con la
forma vieja** y avisan por consola. Al publicar las reglas, el siguiente guardado de cada registro
lo migra solo. La lectura entiende las dos formas para siempre, así que los documentos anteriores a
esta fase siguen funcionando sin tocarlos.

Mismo criterio en la lectura: si `obtenerFotoPerfilCliente()` no puede leer la subcolección, la
vista se queda con la miniatura en vez de mostrar un hueco.

### Borrado en cascada (que Firestore no hace)

Firestore **no borra subcolecciones** al borrar el documento padre. Se agregó la limpieza explícita
en `eliminarCliente()` (borra `perfil/foto`) y en `eliminarEvidencia()` (borra `original/imagen`).
En ambos casos, si la limpieza falla se sigue con el borrado principal: dejar un huérfano invisible
es mucho menos grave que un botón de eliminar que no elimina.

### `storage.rules` — reescrito

Storage **sigue sin usarse** (las fotos van en Firestore), pero `firebase.json` lo declara, así que
el archivo gobierna el bucket. El borrador anterior decía `allow read, write: if request.auth != null`:
cualquier cuenta autenticada del proyecto —**incluida una dada de baja**, que conserva credenciales
válidas en Authentication— podía leer y escribir todo el bucket. Ahora exige el mismo perfil de
staff activo que Firestore (vía `firestore.get()`), separa evidencias de campo (staff) de documentos
de clientes (oficina), acota a 5 MB y a tipos de imagen reales, y cierra todo lo demás
explícitamente.

### Exenciones de índice

`firestore.indexes.json` declara `fieldOverrides` con `"indexes": []` para los seis campos de
imagen (`fotoPerfilDataUrl`, `fotoPerfilThumbUrl`, y `dataUrl`/`thumbDataUrl` en los grupos
`evidencias`, `perfil` y `original`). Firestore indexa **todos** los campos por omisión; indexar un
string de cientos de KB que nunca se filtra ni se ordena es costo puro de almacenamiento y de
escritura.

### Verificación

- `tsc -b` con `strict` en la máquina del usuario: **0 errores**. `npm run build` completo en el
  contenedor: **✓ built**, 2,198 módulos.
- **11 aserciones en navegador real** (Playwright + Chromium) sobre `imageCompression`: una foto de
  entrada de 14.59 MB queda en 455,728 bytes de base64 (**43.5%** del límite), `bytesBase64`
  coincide con la longitud real del data URL y es exactamente 4/3 de `bytes`, las miniaturas salen
  96×96 y 192×192 con el peso esperado, y el recorte de una imagen rectangular sale cuadrado.
- **Prueba de humo de interfaz** con tres clientes falsos (legado / forma nueva / sin foto) y dos
  evidencias falsas (legado / forma nueva): la tabla pinta el avatar de 320 px del documento legado
  y el de 96 px del nuevo; el expediente sube solo a 320 px al cargar el original; la galería pinta
  la miniatura de 192 px y **solo al ampliar** pide el original de 600 px, con su spinner. Cero
  errores de página. Los parches de prueba vivieron **solo en la copia del contenedor** y se
  revirtieron; verificado que no queda rastro.

### Publicación (2026-08-30) y un hallazgo grave de camino

**`firestore.rules` → publicado a las 3:21 p.m.** 315 líneas, pegadas por portapapeles (ver el
método en la sección 9.14). El editor no marcó ningún error de sintaxis.

**Las 6 exenciones de índice → creadas** desde Índices → Automáticos → Exenciones, todas con
alcance de **Colección** y los tres tipos (Ascendente, Descendente, Matrices) **inhabilitados**:
`clientes/fotoPerfilDataUrl`, `clientes/fotoPerfilThumbUrl`, `evidencias/dataUrl`,
`evidencias/thumbDataUrl`, `perfil/dataUrl`, `original/dataUrl`. Nota de método: la consola se
colgó a mitad de la cuarta y hubo que recargar; las ya guardadas persisten del lado del servidor,
solo se pierde la que está a medias.

#### ⚠️ HALLAZGO: las reglas de Storage publicadas NO eran las del repositorio

Al abrir el editor de reglas de Storage para publicar, lo que estaba **realmente vigente** no era
`storage.rules` del proyecto, sino el **andamiaje por defecto de Firebase**:

```
match /{allPaths=**} {
  allow read, write: if request.time < timestamp.date(2026, 9, 24);
}
```

Es decir: **el bucket estaba abierto a cualquiera en internet, sin sesión, hasta el 24 de
septiembre de 2026** — 25 días más. Con el bucket vacío no había información expuesta, pero sí era
un destino de escritura libre en un proyecto **Blaze**: cualquiera podía subir lo que quisiera y
generar egreso facturable. La auditoría había revisado el archivo del repositorio y lo había
marcado como "borrador flojo"; el archivo nunca se había desplegado, así que **lo flojo no era el
borrador sino lo que estaba en producción**. Lección de método: para reglas, la fuente de verdad es
la consola, no el repositorio.

**Cerrado y verificado.** Se publicó una versión que exige sesión iniciada, valida tipo y tamaño de
imagen (5 MB, jpeg/png/webp/heic/heif) y cierra explícitamente todo lo demás. Prueba contra el
evaluador real: `get` sin autenticar sobre `evidencias/prueba/foto.jpg` →
**"Se rechazó la operación de lectura simulada"** ✅

**Por qué la versión publicada NO distingue por rol** (y la del repositorio sí lo intentaba): leer
`/usuarios/{uid}` desde las reglas de Storage exige otorgar un **rol de IAM adicional** a la cuenta
de servicio de Storage — la consola lo pide con "Aprovisionar reglas entre servicios" → "Adjuntar
permisos". Eso es un cambio de permisos del proyecto y lo decide el dueño, no el código, así que se
canceló ese diálogo y se publicó la versión sin dependencia de IAM. Quita el peligro real (acceso
anónimo) sin escalar permisos. Cuando de verdad se migre a Storage conviene otorgar ese rol y
volver a la versión por rol (`isStaff` / `isOficina`), que quedó descrita en los comentarios de
`storage.rules`.

### Lo que sigue pendiente, y solo lo puede hacer el usuario

1. **Rotar la clave de Google Maps/Vision** en GCP, restringirla por API y por referrer, y poner
   alerta de presupuesto. Sigue expuesta en el bundle ya publicado. (Viene de la fase 1.)
2. **Confirmar los 7 secrets del repositorio en GitHub** (Settings → Secrets and variables →
   Actions). Sin los respaldos quemados en el código, el deploy depende de ellos. (Fase 1.)
3. **Decidir si se otorga el rol de IAM** para que las reglas de Storage puedan leer Firestore.
   No corre prisa: Storage no se usa todavía y el bucket ya está cerrado.

### Detalle menor detectado, no corregido (va a la fase de UI)

En `EvidenciasSection`, el botón de eliminar es un overlay que cubre **la miniatura entera** al
pasar el mouse: quien quiera ampliar una foto tiene el botón de borrar justo debajo del cursor. Se
detectó porque la prueba automatizada no podía hacer clic en la miniatura sin toparse con él. No se
tocó en esta fase (la regla de orden es funcionalidad antes que UI), pero conviene arreglarlo
cuando toque la pasada de interfaz.

---

## 9.16 · Overhaul FASE 3 — Bugs funcionales (Paso 17)

> Diez cosas que daban un resultado **incorrecto en silencio**. Nada de esto se veía roto: la app no
> tronaba, no marcaba error, simplemente contestaba mal. Cero cambios de diseño.

### 1. El filtro «Tipo de vehículo» no filtraba: ocho de nueve opciones vaciaban la tabla

El desplegable ofrecía Sedán, SUV, Pickup, Camión, Motocicleta, Van, Tractocamión y Remolque. El
tipo real es `"Taxi" | "Particular" | "Camion" | "Moto" | "Otro"`. Solo «Otro» coincidía; las demás
no devolvían nada. Un `as FiltroTipo` había apagado el error que TypeScript sí habría atrapado.

Se creó **`TIPOS_VEHICULO` + `TIPO_VEHICULO_LABELS` en `types/common.ts`** como fuente única, y
tanto el filtro como el formulario se generan desde ahí — así no puede volver a divergir. Las
etiquetas son solo de pantalla ("Camion" se lee "Camión", "Moto" se lee "Motocicleta"); **el valor
guardado en Firestore no cambia**, así que no hay migración ni ajuste de reglas.

### 2 y 3. Inventario por escáner: un `catch` que mentía y una condición de carrera

**El catch:** al editar una fila del lote, si la consulta a Firestore fallaba, la fila quedaba en
`"nuevo"` —lista para guardar— **y sin ningún aviso**. Se habría dado de alta como nuevo un GPS que
podía ya existir. La misma falla, dos funciones más arriba, se manejaba al revés. Ahora se
comportan igual: la fila queda fuera del lote y sale un toast.

**La carrera:** la comprobación de duplicado leía `rows` del closure del render actual y la
verificación contra Firestore es asíncrona, así que dos disparos seguidos de la pistola con el
mismo código pasaban los dos filtros y terminaban escribiéndose **dos veces en el mismo
`writeBatch`** — justo lo que la comprobación existía para evitar. Se cambió por un
`useRef<Set<string>>` que se consulta y **reserva de forma síncrona**, antes de cualquier `await`.
Se libera al quitar una fila, al limpiar errores, al vaciar la lista y al guardar el lote.

### 4. Una mensualidad sin vehículo marcado no le abonaba a nadie

El formulario invitaba explícitamente a dejarlo vacío, la validación no lo exigía, y
`facturacion.ts` indexa los pagos **exclusivamente por vehículo**. El cobrador registraba la
mensualidad, la veía listada en el expediente, y el cliente seguía apareciendo como moroso de ese
mes: dinero cobrado que el sistema no reconocía. Ahora, **solo para concepto "Mensualidad"**, se
exige al menos un vehículo, y el texto de ayuda lo explica en vez de invitar a lo contrario. Los
demás conceptos (Instalación, Reparación, Otro) siguen pudiendo ser pagos generales del cliente.

### 5. Nada impedía cobrar dos veces el mismo mes al mismo vehículo

La validación solo revisaba que no hubiera un mes repetido **dentro del mismo formulario**, nunca
contra los pagos ya registrados — aunque el componente ya recibía el arreglo completo y ya lo usaba
para calcular el adeudo sugerido. El duplicado entraba al total cobrado del mes pero el adeudo no
se movía, y nadie se enteraba. Ahora avisa con placas y mes: *«Estos meses ya están pagados:
AAA-111 · ago 2026»*.

### 6. Ninguna fecha tenía tope (y una fecha futura apagaba la facturación en silencio)

Ningún `type="date"` del proyecto tenía `max`. Una fecha de nacimiento futura hacía desaparecer la
edad sin explicación — de hecho el único cliente de la base tiene `fechaNacimiento: 1 de enero de 1`.
Un `fechaInicioCobro` futuro hacía que el vehículo **nunca generara adeudo**, o sea, dejaba de
facturarse sin ningún aviso. Y los períodos admitían `2099-12`.

Se pusieron topes en nacimiento, inicio de cobro, fecha de pago y mes del período. **NO** se le puso
tope a `fechaProgramada` de Mantenimientos: ahí una fecha futura es justamente el caso de uso
(programar un servicio).

**De pasada, un bug de zona horaria:** el valor por defecto de la fecha de pago se calculaba con
`toISOString()`, que trabaja en **UTC**. En Comitán (UTC-6) eso devuelve la fecha de **mañana** a
partir de las 6 de la tarde. Se cambió por `hoyISO()` (`utils/format.ts`), que usa los getters
locales. Cualquier fecha nueva del proyecto debería usar ese helper.

### 7. Dos rótulos del expediente que contaban mal

«Vehículos Activos» mostraba el total del cliente **sin filtrar por estatus**: un cliente con dos
unidades dadas de baja leía «Vehículos Activos: 2». Ahora el rótulo dice «Parque Vehicular» (que es
lo que de verdad lista) y el contador muestra `activos/total` cuando no coinciden. Y debajo del
importe, «Total acumulado de N unidades» usaba el total de vehículos cuando la suma solo incluye
**los que tienen cuota configurada**; ahora cuenta esos.

### 8. Enums crudos de base de datos en pantalla

El expediente del vehículo imprimía `FALLA_CABLEADO_CORTE` y `EN_PROCESO` teniendo los diccionarios
de etiquetas en `common.ts`, y los períodos salían como `2026-08` en ambos expedientes existiendo
`etiquetaPeriodo()`, que sí se usa en Finanzas para el mismo dato. Corregido en los cuatro lugares.

### 9. La transacción atómica que nadie usaba — con un matiz

La auditoría decía «usar la transacción atómica que ya existe». **Ese diagnóstico era impreciso y
conviene dejarlo asentado:** `traspasarGpsAVehiculo` resuelve un caso DISTINTO (el mismo GPS pasando
a otro vehículo), no el de Mantenimientos, que es el mismo vehículo cambiando de GPS. No se podía
simplemente llamar.

Lo que sí era cierto es el problema: Mantenimientos hacía `desinstalarGpsDeVehiculo` y luego
`instalarGpsEnVehiculo` en dos llamadas seguidas. Cada una era atómica por separado, pero **la
pareja no**, y el propio código lo admitía en su mensaje de error: *«Se quitó el GPS anterior, pero
no se pudo instalar el nuevo… El vehículo quedó sin GPS»*. Se escribió
**`cambiarGpsDeVehiculo()`** en `gpsService.ts`: un solo `runTransaction` con las mismas escrituras
y validaciones, y los mismos dos eventos de bitácora. O se hacen las dos cosas o no se hace ninguna.
Las funciones viejas se conservan intactas para sus propios usos.

### 10. Dos contadores de «cargando» que daban la pantalla por lista estando vacía

Dashboard y Finanzas incrementaban un contador en **cada instantánea** en vez de una vez por fuente.
Como `onSnapshot` emite varias veces por fuente (caché primero, servidor después, y otra vez con
cada cambio), bastaba con que `pagos` emitiera seis veces antes de que llegaran clientes y vehículos
para que la pantalla se diera por cargada — en Finanzas eso significa una tabla de estado de cuenta
vacía, que en cobranza se lee como «nadie debe nada». Ahora se marca con un `Set` de fuentes, el
patrón que `ReportsPage` ya usaba bien.

### Verificación

- `tsc -b` con `strict` en la máquina del usuario: **0 errores**. `npm run build`: **✓ built**.
  `oxlint`: **0 errores** (20 avisos, exactamente los que el proyecto ya traía).
- **Prueba de humo en navegador real** (Playwright + Chromium) con datos falsos: el filtro ofrece
  ahora seis opciones —todas existentes— y filtrar por «Taxi» devuelve **1 fila** en vez de vaciar
  la tabla; el diálogo de pago **rechaza** una mensualidad sin vehículo y **rechaza** cobrar un mes
  ya pagado, con el mensaje correcto; `max` de la fecha de pago = hoy y del mes = mes actual. Cero
  errores de página. Los parches de prueba vivieron solo en la copia del contenedor y se revirtieron
  (verificado: no queda rastro).

---

## 9.17 · Overhaul FASE 4 — Red de seguridad para el usuario (Paso 18)

> Que nadie pierda trabajo ni mueva algo del mundo real sin querer. A diferencia de la fase 3, aquí
> **no había ningún bug**: todo funcionaba exactamente como estaba escrito. El problema era que
> estaba escrito sin red.

### Dos piezas compartidas, y una decisión sobre qué NO tocar

- **`components/common/ConfirmDialog.tsx`** — confirmación reutilizable: título, descripción, caja de
  aviso, variante de peligro y estado `cargando`. Ese `cargando` no es cosmético: deshabilita el
  botón y bloquea el cierre, que es lo que evita el doble clic en operaciones que no son idempotentes.
- **`hooks/useCierreSeguro.ts`** + **`components/common/ConfirmarDescarte.tsx`** — la guarda de
  cambios sin guardar, con el mismo texto en todos lados.

**Lo que se dejó igual a propósito:** el proyecto ya tenía **cinco copias** casi idénticas del
diálogo de borrado, cada una con su estado y su handler (~350 líneas duplicadas). Unificarlas es un
refactor sin necesidad funcional —esos diálogos funcionan— y con riesgo real de regresión, así que
va a la fase de pulido. El componente nuevo se usó **solo donde no había nada**.

### La guarda de cambios sin guardar (8 diálogos)

Radix llama a `onOpenChange(false)` para las **tres** formas de salir: la tecla ESC, un clic fuera
del recuadro y la ✕ del encabezado. Los formularios la tenían conectada directo al `onOpenChange`
del padre, así que media alta de cliente capturada + un clic de más = todo perdido, sin una sola
pregunta y sin rastro de qué pasó. Es el accidente más fácil de tener en toda la app.

Cubiertos: Cliente, Vehículo, Pago, Mantenimiento, Usuario, GPS, Cambio de estatus de GPS y
Corrección de fila del lote. **La pregunta solo aparece si de verdad se tocó algo** — salir de un
formulario intacto sigue siendo instantáneo, que es lo que evita que la gente aprenda a ignorar el
aviso.

Cómo se detecta "hay cambios", según el diálogo:
- Los cinco formularios grandes tienen un `update()` central: se marca `tocado` ahí.
- `GpsFormDialog` tiene ocho `useState` sueltos: `onInput` en el `<form>` cubre todo lo que se
  escribe, y los `Select` de Radix —que no emiten eventos nativos— se marcan en su `onValueChange`.
- `GpsStatusDialog` y `BatchRowEditDialog` **no necesitan bandera**: su estado inicial es una
  función pura de la prop, así que se compara contra el original. Es exacto y no se puede desfasar.

### Confirmación donde no había ninguna

| Acción | Por qué ahora pregunta |
|---|---|
| **Quitar un GPS de un vehículo** | Mueve inventario físico y deja un evento en la bitácora, que es **inmutable**: no se puede deshacer desde la interfaz, solo agregar el movimiento contrario. |
| **Vaciar el lote de escaneo** | Un técnico con 50 IMEIs escaneados los perdía todos de un clic. Si no hay lecturas válidas pendientes, no pregunta: la fricción se pone solo donde hay algo que perder. |
| **Borrar una evidencia** | La foto vive únicamente en Firestore: no hay papelera ni respaldo. Y el botón de borrar es un overlay que cubre la miniatura entera, el mismo cuadro que uno pulsa para ampliarla. |
| **Cambiar el estatus de un vehículo** | El botón **cicla** entre tres estados (Activo → Inactivo → En Taller → Activo). Un doble clic te dejaba dos estados adelante, en uno que no querías. El diálogo dice a dónde va y explica el ciclo. |
| **Desactivar un usuario** | Deja a alguien fuera del sistema al instante. |
| **Desactivar un cliente** | Sale de los listados activos. |

**Criterio deliberado: la fricción se pone donde está la consecuencia, no en el par de acciones.**
Desactivar pregunta; **reactivar no**, porque reactivar no le hace daño a nadie. Preguntar en ambos
lados sería el doble de fricción por la mitad de valor, y así es como la gente aprende a darle
"Aceptar" sin leer. Las cuatro mutaciones ganaron además estado de carga, que es lo que de verdad
mata el doble clic.

### Cliente duplicado detectado antes de crear

Había validación de duplicados para placas y para IMEI, pero para clientes ninguna. Ahora
`buscarClientesSimilares()` consulta por **teléfono** (ya normalizado) y por **CURP** antes de crear.

**Avisa, no bloquea** — y esa diferencia es el diseño, no una concesión: una placa repetida es
imposible, pero dos personas sí pueden compartir el teléfono de la casa o del negocio. El diálogo
nombra a quién se parece, con su teléfono y su CURP, y ofrece «Crear de todas formas».
**El nombre no se usa como criterio a propósito:** los homónimos son comunes y avisar por nombre
generaría tanto ruido que la gente aprendería a ignorar el aviso — que es peor que no tenerlo.
Si la consulta falla, se sigue de largo: no poder revisar duplicados no puede impedir dar de alta.

### Verificación

- `tsc -b` con `strict`: **0 errores**. `npm run build`: **✓ built**. `oxlint`: **0 errores**
  (20 avisos, los mismos de antes).
- **13 aserciones en navegador real** (Playwright + Chromium): ESC **sin** cambios cierra directo;
  ESC **con** cambios pregunta y el formulario sigue vivo detrás; «Seguir editando» lo conserva con
  los datos intactos; un clic fuera también pregunta; «Salir y descartar» cierra todo; el aviso de
  cliente duplicado aparece y **nombra al registro existente**; el cambio de estatus anuncia
  «AAA-111 pasará de Activo a Inactivo» y explica el ciclo; cancelar no cambia nada. Cero errores de
  página. Los parches de prueba vivieron solo en la copia del contenedor y se revirtieron
  (verificado byte a byte contra los archivos del usuario).

---

## 9.18 · Overhaul FASE 5 — Navegación y contexto (Paso 19)

> «Sé dónde estoy, cómo llegué y cómo regreso.» Todo el detalle de KOTAN Fleet vivía en modales que
> son estado de React y **nunca tocaban el historial**. De ahí salían casi todos los problemas de
> esta sección.

### La decisión de fondo: parámetro de búsqueda, no ruta propia

La auditoría pedía «rutas con parámetro para expedientes». **No se hizo así, a propósito.** Convertir
los expedientes en rutas (`/clientes/:id`) obliga a rehacer las páginas y la carga de datos de los
diálogos —con riesgo real de regresión— para llegar exactamente al mismo lugar. Sincronizarlos con
un parámetro de búsqueda (`/clientes?expediente=<id>`) da lo mismo que se pedía:

- **URL compartible y recargable.** Se puede copiar y mandar por WhatsApp el expediente de un
  cliente, y al abrirlo aparece ese expediente.
- **El botón «atrás» cierra el modal** en vez de abandonar el módulo. En Android, el botón físico de
  retroceso —el gesto universal de «cerrar esto»— ya no tira a la persona fuera del sistema.
- **Cero cambios en los diálogos.**

Todo vive en `src/hooks/useUrlEstado.ts`, con dos piezas: `useExpedienteEnUrl` y `useFiltroEnUrl`.

**La regla de historial es lo que hace que se sienta bien:** abrir un expediente **empuja** una
entrada (por eso «atrás» lo cierra); cambiar un filtro **reemplaza** (por eso «atrás» desde una lista
filtrada sale del módulo, en vez de deshacer veinte teclas de búsqueda una por una).

### Beneficio que no estaba en el plan

Como el expediente ahora se resuelve **contra la lista viva** (`items.find(...)`) en vez de guardarse
como objeto en estado, se cerró de paso otro hallazgo Alto de la auditoría: *«Los datos del cliente
son una foto congelada; las pestañas están en vivo»*. Antes, con el expediente abierto, si alguien
corregía el teléfono, el encabezado seguía mostrando lo viejo mientras la tabla de abajo se
actualizaba sola — **y el formulario de edición recibía ese mismo objeto rancio, así que «Guardar
cambios» reescribía con datos viejos.** Eso ya no pasa.

### El botón muerto

Desde Vehículos, `onEditar={() => { setClienteViendoDetalle(null); }}` — los dos botones que
alimentaba, «Editar Datos» arriba y «Editar cliente» en el pie, **cerraban el expediente y no abrían
nada**. Se pulsaba Editar, todo desaparecía, y parecía que la app se había colgado.

Ahora `ClientFormDialog` también se monta en Vehículos, así que editar al cliente **no obliga a
cambiar de módulo**, y al cerrar el formulario se regresa al expediente del cliente. Mismo criterio
en Clientes: editar desde un expediente devuelve al expediente, no a la tabla.

### Filtros, búsqueda y pestañas que sobreviven

Clientes y Vehículos guardan búsqueda y filtros en la URL (`?q=&estatus=&tipo=&doc=` / `&gps=`).
Las pestañas de Finanzas, Mantenimientos y Reportes eran `defaultValue` **no controlado**, así que al
ir a otro módulo y volver siempre se regresaba a la primera; ahora son controladas y viven en `?tab=`.

Detalle deliberado: al cambiar un filtro se cierra cualquier expediente abierto. La fila que se
estaba viendo podría ya no estar en la lista filtrada, y quedaría un modal huérfano encima de otros
resultados.

### «Ver en mapa» que sí lleva a alguien

Antes cerraba el expediente y navegaba a `/mapa` a secas, que hace `fitBounds` sobre **todos** los
clientes: la persona aterrizaba en un mapa con N pines sin saber cuál era el suyo. Ahora va a
`/mapa?cliente=<id>`, y el mapa centra y abre el globo de ese cliente.

Y **el botón desaparece cuando el cliente no está geolocalizado** — antes se ofrecía incluso con la
etiqueta «Pendiente» al lado, o sea justo cuando garantizadamente no estaba en el mapa. En su lugar
se explica por qué no aparece. En el expediente del vehículo pasa lo mismo: su posición en el mapa es
la del domicilio de su cliente, así que sin cliente ubicado no hay nada que rastrear.

### Dos detalles de ubicación

- **`<title>` por ruta.** Era fijo en `index.html`, así que con varias pestañas abiertas —normal en
  una oficina: una en Clientes, otra en Finanzas— todas se llamaban igual. Las nueve páginas pasan
  por `PageContainer`, así que se resolvió en un solo lugar.
- **La barra móvil marca «Más».** En móvil el Sidebar está oculto y la barra inferior solo muestra 4
  de los 9 módulos: estando en Finanzas, Inventario, Mantenimientos, Reportes o Usuarios **nada
  aparecía seleccionado**. Ahora se marca «Más», que es por donde se llegó.

**Migas de pan: no se pusieron, a propósito.** La auditoría las listaba como «donde aporten», y con
una jerarquía de dos niveles (módulo → expediente) una miga diría «Clientes › Ana López» — que es
exactamente lo que ya dicen el `<h1>` y el encabezado del expediente. Sería decorado, no orientación.

### Verificación

- `tsc -b` con `strict`: **0 errores**. `npm run build`: **✓ built**. `oxlint`: **0 errores**
  (20 avisos, los mismos de siempre).
- **13 aserciones en navegador real:** el título de la pestaña dice «Clientes · KOTAN Fleet»; abrir
  un expediente pone `?expediente=c1`; **«atrás» cierra el expediente y NO abandona `/clientes`**;
  una URL pegada abre el expediente correcto; cerrar un expediente abierto por enlace no saca de la
  app; la búsqueda queda en la URL, filtra la tabla, **no crece el historial** (3 → 3) y sobrevive a
  recargar; abrir el cliente desde Vehículos usa `?cliente=c1`; y **«Editar cliente» abre de verdad
  el formulario** con los datos del cliente cargados. Cero errores de página. Parches de prueba
  revertidos y verificados con `diff`.

---

## 9.19 · Overhaul FASE 6 — El expediente como centro de información (Paso 20)

> «Todo lo que hace falta ya está cargado; solo hay que mostrarlo.» El expediente del cliente estaba
> bien hecho en lo que mostraba, pero no respondía la pregunta principal del negocio.

### El adeudo, donde se necesita

El expediente **nunca importaba `utils/facturacion.ts`**. Lo único financiero que calculaba era la
suma de cuotas mensuales. Pero ya estaba suscrito a vehículos y a pagos — que es **exactamente** lo
que piden `estadoCuentaVehiculo` y `estadoCuentaCliente` para devolver monto adeudado, meses de
atraso y períodos vencidos. Responder «¿este cliente debe?» obligaba a cerrar el expediente, ir a
Finanzas y buscarlo otra vez por nombre.

Ahora la tarjeta financiera del expediente muestra, según el caso:

- **Al corriente**, en verde, cuando no debe nada;
- **«No genera adeudo»** cuando ninguna unidad tiene cuota configurada — que es distinto de estar al
  corriente y conviene no confundirlos;
- o el **adeudo**: monto, meses de atraso, y **qué placas deben qué meses**
  («AAA-111 debe may 2026, jun 2026, jul 2026, ago 2026»), con un botón **Registrar pago** al lado.

Ese botón lleva a `/finanzas?nuevoPago=<clienteId>`, que abre el registro de pago **con el cliente ya
puesto**. Antes había que cambiar de módulo y volver a buscarlo en un desplegable sin buscador.

### Los expedientes dejan de mentir mientras cargan

Ninguno de los dos diálogos de detalle tenía estado de carga. Durante el hueco, el expediente decía
«Este cliente aún no tiene vehículos registrados» y la pestaña decía «Vehículos (0)»: **información
falsa presentada como hecho**, y justo la que la gente alcanza a leer. Ahora ambos distinguen
«cargando» de «no hay», en las tres tablas y en el cálculo del adeudo.

### La pestaña que se quedaba pegada

Reproducible: abrir el cliente A, ir a «Pagos», cerrar, abrir el cliente B — se abría en «Pagos». El
diálogo no se desmonta al cerrar (solo deja de pintar), así que `activeTab` sobrevivía. Ahora se
reinicia al abrir y al cambiar de registro, en los dos expedientes.

### El callejón sin salida

Desde Vehículos se podía saltar al expediente del cliente, pero **no al revés**: las filas de
vehículos del expediente del cliente no eran clicables. Ahora abren el expediente de esa unidad — y
dentro de Vehículos el salto es interno, sin cambiar de módulo.

### Búsqueda: acentos y teléfono

Dos hallazgos Alto que rompían el uso real, ambos en el mismo flujo de cobranza.

**Los trece filtros usaban solo `.toLowerCase()`.** En un padrón mexicano eso significa que «munoz»
no encuentra a Muñoz, «garcia» no encuentra a García y «rodriguez» no encuentra a Rodríguez — y quien
captura casi nunca escribe los acentos. La normalización NFD **ya existía en el proyecto**
(`plateOcrService.ts`) pero no había llegado a las búsquedas. Se agregaron `normalizarTexto()` e
`incluyeTexto()` a `utils/format.ts` y se aplicaron a los **54 sitios de comparación** de los siete
módulos con buscador.

**El teléfono se pintaba formateado y se buscaba sin formato.** El expediente muestra
«961 123 4567» y el buscador comparaba contra el valor guardado, que no tiene espacios: copiar lo que
la propia app muestra y pegarlo en el buscador **no encontraba nada**. `coincideTelefono()` compara
solo dígitos, así que da igual cómo se escriba.

De paso, `formatearTelefono` era una función local del expediente del cliente, así que el expediente
del vehículo pintaba el mismo teléfono crudo. Se movió a `utils/format.ts` y ahora los dos coinciden.

### Lo que NO se hizo, y por qué

**«Unificar los dos expedientes sobre el mismo esqueleto»** queda fuera. Es un refactor de código que
funciona, la propia auditoría lo clasifica como Medio/pulido, y el riesgo de regresión no se paga con
ninguna mejora que el usuario note. Sí se arreglaron las divergencias **visibles** (el teléfono
crudo, el estado de carga, la pestaña pegada); la unificación estructural va a la fase de pulido.

**«Datos en vivo en vez de foto congelada»** ya había quedado resuelto en la fase 5 como efecto
secundario de resolver el expediente contra la lista viva (ver §9.18).

### Verificación

- `tsc -b` con `strict`: **0 errores**. `npm run build`: **✓ built**. `oxlint`: **0 errores**
  (25 avisos, 5 más que antes, todos de las dos categorías que el proyecto ya tenía —
  `set-state-in-effect` en los efectos que sincronizan con las suscripciones).
- **14 aserciones en navegador real:** «munoz» encuentra a Muñoz, «garcia» encuentra a García y
  escribirlo **con** acento también funciona; el teléfono se encuentra con espacios («961 123 4567»)
  y sin ellos; el expediente muestra **Adeudo $1,200.00 · 4 meses de atraso · AAA-111 debe may, jun,
  jul, ago 2026**; la fila del vehículo abre `/vehiculos?expediente=v1`; y «Registrar pago» llega a
  Finanzas con el diálogo abierto y el cliente puesto. Cero errores de página.
- Nota de la prueba: la primera corrida marcó falla porque **mi aritmética estaba mal**, no el
  código — `mesesEntre()` incluye ambos extremos, así que un cobro que inició hace 3 meses lleva 4
  períodos vencidos. La app tenía razón.

---

## 9.20 · Overhaul FASE 7 — Formularios que dicen todo lo que está mal (Paso 21)

> Quien captura pasa el día en cinco diálogos. Todos validaban igual: se llenaba, se enviaba, y un
> toast decía **el primer** problema. Se corregía, se reenviaba, y aparecía el segundo. Con seis
> campos obligatorios eso son seis viajes de ida y vuelta para una sola alta.

### El patrón: errores por campo, todos a la vez

Dos piezas nuevas, sin dependencias:

- **`src/hooks/useErroresCampo.ts`** — guarda un objeto `{ campo: mensaje }`. `mostrar(errores)`
  devuelve `true` si hay al menos uno y, en el mismo golpe, hace `scrollIntoView` + `focus` sobre el
  **primero** (dentro de un `requestAnimationFrame`, para que el DOM ya tenga pintados los
  mensajes). `limpiar(campo)` borra solo el de ese campo; `limpiarTodos()` al abrir el diálogo.
- **`src/components/common/CampoError.tsx`** — pinta `<p id="{campo}-error" role="alert">` con
  ícono. Junto viene `propsInvalido(campo, mensaje)`, que devuelve `aria-invalid` y
  `aria-describedby` **solo cuando hay error** — así el lector de pantalla lee el mensaje al llegar
  al campo, y no hay atributos sobrantes cuando todo está bien.

La forma vieja `validar(): string | null` (que devolvía el primer problema y cortaba) pasó a
`validar(): Partial<Record<Campo, string>>` (que los junta todos) en los cinco diálogos:
**Vehículo, Cliente, Usuario, Pago y Mantenimiento**. El `toast` ya no repite el mensaje: ahora
**nombra el campo** («Falta corregir: el monto.») o cuenta («Faltan 3 campos por corregir.»), porque
el detalle ya está escrito debajo de cada control.

Los cinco `<form>` llevan `noValidate` y se les quitó el `required` nativo: con las dos validaciones
encendidas, el navegador mostraba su propio globo — en su idioma, en su estilo, y solo del primer
campo — y bloqueaba la nuestra antes de que corriera.

### Detalles que costaban capturas

- **Foco inicial.** Radix enfoca el primer elemento enfocable, que en estos diálogos era el botón de
  cerrar o (en Clientes) **«Escanear INE»**: un ENTER reflejo abría la cámara. Los cinco diálogos
  ahora hacen `onOpenAutoFocus` sobre su primer campo real (`placas`, `nombreCompleto`, `nombre`,
  `clienteId`, `vehiculoId`).
- **Año del vehículo.** El campo mostraba `0` y había que borrarlo antes de escribir. Ahora
  `value={form.anio || ""}`.
- **RFC y CURP.** Los mensajes decían «debe tener 13 caracteres». Ahora describen la estructura
  esperada, que es lo que permite encontrar el error sin contar letras.
- **IMEI del lote (`BatchRowEditDialog`).** Se podía «Aplicar a la fila» con el campo vacío y la
  lectura del lote se quedaba **sin IMEI**. Ahora el botón se deshabilita y, si se fuerza el envío,
  el campo lo dice.
- **`GpsAssignDialog` no era un `<form>`**: ENTER no hacía nada. Ahora sí, y **solo asigna** —
  quitar un GPS mueve inventario físico y deja bitácora inmutable, así que sigue exigiendo su clic y
  su confirmación.

### Etiquetas que no etiquetaban nada

Catorce `<Label>` no tenían `htmlFor` y veintisiete `SelectTrigger` no tenían `id`: al hacer clic en
el rótulo no pasaba nada, y un lector de pantalla anunciaba el control sin nombre.

- Se emparejaron los que rotulan **un** control: `gpsMarca`, `gpsTecnico`, `simCarrier`,
  `gpsEstatus` (GpsFormDialog), `nuevoEstatus` (GpsStatusDialog), `loteMarca` (BatchRowEditDialog),
  `marcaMasiva`, `modeloDetalleMasivo` y `lectorImei` (InventoryIntakePage), `gpsStock`
  (GpsAssignDialog), `vehiculoId`/`tipoServicio`/`gpsNuevo` (Mantenimiento) y `clienteId`/`monto`/
  `fechaPago` (Pago).
- `QuickScanBar` recibió una prop **`id`** opcional que pasa a su `<input>` interno — no tenía forma
  de ser etiquetado desde fuera.
- Los que rotulan un **grupo** (módulos de un usuario, opciones de contraseña, lista de vehículos,
  lista de meses) no podían usar `htmlFor` porque no apuntan a un solo control: llevan
  `role="group"` + `aria-labelledby`.
- «GPS actualmente instalado», en Mantenimiento, rotulaba un párrafo informativo: era `<Label>` por
  error. Pasó a ser un `<p>` con el mismo aspecto, para no prometer un control que no existe.
- Los dos filtros sueltos de Inventario (estatus y marca), que no tienen rótulo visible por diseño,
  recibieron `aria-label`.

### Lo que NO se tocó

- Ninguna regla de validación se relajó. Los mensajes cambian de forma y de lugar; las condiciones
  son las mismas, incluida la de mensualidad-sin-vehículo y la de mes ya cobrado de la Fase 3.
- «Agrupar el alta de Vehículos por secciones» se deja para la fase de diseño (9): es un cambio
  visual de un formulario largo y no arregla ningún error de captura.

### Verificación

- `tsc -b` con `strict`: **0 errores**. `npm run build`: **✓ built in 3.56s**. `oxlint`: **0
  errores** y **0 avisos nuevos** — los dos `exhaustive-deps` que introdujo `limpiarTodos` se
  cerraron agregándolo a la lista de dependencias (es un `useCallback` estable).
- **13 aserciones en navegador real** (Chromium, diálogos montados en aislamiento): el foco inicial
  cae en el primer campo en Vehículo y en Pago; enviar vacío produce **4 mensajes a la vez** en
  Vehículo y **3** en Pago (antes: 1); los controles quedan `aria-invalid` y su
  `aria-describedby` apunta al mensaje; el foco salta al primer campo con error; escribir en un
  campo limpia **solo** su error (4 → 3); ENTER envía; salir con cambios sigue preguntando; el grupo
  de vehículos del pago está rotulado con `role="group"`; y el botón «Asignar» de GPS ya es
  `type="submit"`. Cero errores de página.

---

## 9.21 · Overhaul FASE 8 — Móvil de verdad (Paso 22)

> Era la dimensión más débil del proyecto y la que más importa: los técnicos trabajan en celular,
> junto al vehículo. La app **se veía** en 390px; operarla era otra cosa.

### Las 14 tablas: de una columna y media a lo que hace falta

Ninguna de las 14 tablas ocultaba columnas. El único mecanismo era `overflow-auto`: en 390px se
veían **una columna y media de siete**, sin sombra ni gradiente que insinuara que había más, y con
«Acciones» siempre al final — editar o eliminar exigía arrastrar ~700px en cada fila.

Editar celda por celda (siete `<th>` y siete `<td>` por tabla, con filas condicionales de
«cargando» y «sin datos» en medio) era la forma más fácil de desalinear un encabezado de su
columna. En vez de eso, la columna se oculta **desde el `<table>`**, con dos familias de clases
nuevas en `index.css`:

- `.col-movil-N` — esa columna no se ve por debajo de 640px;
- `.col-tableta-N` — no se ve por debajo de 1024px.

`nth-child` cuenta las celdas reales, así que el `<th>` y el `<td>` **no se pueden desalinear**, y
las filas de una sola celda con `colSpan` (cargando / sin datos) no se ven afectadas. Una edición
por tabla, catorce en total, cada una con un comentario que dice qué queda a la vista:

| Listado | En 390px queda |
|---|---|
| Clientes | Nombre / Padrón · Estatus · Acciones |
| Vehículos | Placa · Estatus · Acciones |
| Usuarios | Nombre · Estatus · Acciones |
| Finanzas — estado de cuenta | Cliente · **Adeudo** · Acciones |
| Finanzas — pagos | Fecha · Cliente · Monto · Acciones |
| Inventario GPS | IMEI · Estatus · Acciones |
| Inventario — lote escaneado | IMEI leído · **Estatus de Verificación** · Acciones |
| Mantenimientos | Vehículo · Estatus · Acciones |
| Traspasos de GPS | Evento · IMEI · Vehículo nuevo |
| Expedientes (4 tablas) | lo que identifica y el dato que se busca |

El contenedor de toda tabla gana además una **sombra de desplazamiento** en CSS puro: dos capas
«tapa» que viajan con el contenido (`background-attachment: local`) esconden la sombra al llegar al
borde, y dos capas fijas la muestran mientras quede algo fuera. Sin JavaScript y sin librerías.

`ReportTable` forzaba `whitespace-nowrap` en **cada celda**, así que nada envolvía nunca y la tabla
crecía sin límite; ahora solo los rótulos del encabezado lo conservan.

### El botón de cerrar medía 16×16

El `Close` base de `dialog.tsx` y `sheet.tsx` no llevaba ninguna clase de tamaño: su único contenido
era un icono de 16px, pegado al borde derecho, donde el pulgar tiene menos precisión. Y es la forma
principal de cerrar un modal en móvil, donde no hay tecla Escape. Ahora mide **44×44 en móvil** y
36×36 de `sm` en adelante, con el icono del mismo tamaño de siempre.

### El pie de los expedientes quedaba fuera de alcance

`overflow-hidden` en el contenedor anula el scroll del diálogo base, y ni la cabecera ni el pie eran
responsivos: el pie sumaba ~396px de botones **sin `flex-wrap`** dentro de un modal de 390px, así
que «Editar vehículo» quedaba cortado y no se podía tocar. Ahora el pie envuelve, el título del
expediente envuelve junto a su badge de ID, y la cabecera reserva el espacio de la ✕ (`pr-14`).

### Teclados

No había **ni un** `type="tel"` en todo el proyecto. Ahora:

- teléfono del cliente y número de la SIM → `type="tel"` (teclado de marcación);
- ICCID, que son 19-20 dígitos y nunca letras → `inputMode="numeric"`;
- IMEI **no** lleva teclado numérico a propósito: ese campo acepta también un número de serie
  alfanumérico («Ej. 865123045678901 o serie») y en iOS el teclado numérico no deja escribir letras
  — habría cambiado un fastidio por una función perdida. Lo que sí se le quitó fue la autocorrección
  y la mayúscula automática, que era lo que de verdad estorbaba.

### El escáner de lote

Tres cosas a la vez, y las tres en el flujo que más se usa en campo:

1. La barra de escaneo era la **tercera** celda del grid, así que en móvil aparecía al final de una
   tarjeta larga, después de dos campos que casi nunca se cambian. Ahora va `order-first` en móvil.
2. Hacía `autoFocus` al montar y **volvía a enfocar tras cada lectura**: en celular eso abre y
   reabre el teclado encima de la tabla que el técnico necesita verificar. Ahora solo toma el foco
   si el dispositivo apunta con precisión (`(hover: hover) and (pointer: fine)`) — con pistola
   lectora en escritorio se comporta igual que antes; en celular hay que tocar el campo una vez.
3. La columna «Estatus de Verificación» —el único lugar donde se ve «duplicado»— quedaba fuera de
   pantalla. Ahora es una de las tres que sobreviven en 390px.

### Objetivos táctiles y área segura

Ocho controles medían 20-24px: copiar ID / RFC / CURP / VIN / IMEI, el enlace de WhatsApp y limpiar
la búsqueda. Agrandarlos habría cambiado el diseño, así que se amplía **solo la zona que responde al
dedo** con un pseudo-elemento invisible de `inset: -11px`, dentro de `@media (hover: none)`: en
escritorio con ratón no cambia absolutamente nada.

`safe-area-pb` **se usaba en `MobileBottomNav` pero nunca estuvo definida en ningún lado** — era una
clase inexistente, y los ~34px de la barra de gestos del iPhone caían encima de la navegación. Ahora
existe, y el `<meta viewport>` lleva `viewport-fit=cover`, sin el cual `env(safe-area-inset-*)` vale
cero. `h-screen` pasó a `.h-pantalla` (`100vh` como reserva y `100dvh` encima), y el hueco inferior
del contenido a `.pb-barra-movil`, que suma la barra más el área de gestos.

Las pestañas siguen el patrón que ya existía en Reportes: contenedor con `overflow-x-auto` y, de
`sm` en adelante, la rejilla de tres columnas iguales de siempre. Y las cuatro rejillas
`grid-cols-2` sin punto de quiebre dentro de diálogos ahora son `sm:grid-cols-2`.

### Verificación

- `tsc -b` con `strict`: **0 errores**. `npm run build`: **✓ built in 3.52s** (el CSS pasa de 52.30
  a 54.70 kB, 10.40 kB comprimido). `oxlint`: **0 errores, 0 avisos nuevos**.
- **12 aserciones a 390×844** (Chromium, iPhone 12, con táctil): la tabla de clientes deja
  exactamente Nombre · Estatus · Acciones, las celdas de datos ocultan las mismas columnas que el
  encabezado, la fila de «sin datos» sigue completa, la tabla **cabe sin arrastrar** (366px de 366
  disponibles, antes ~1100), la caja lleva las 4 capas de la sombra de desplazamiento, la ✕ mide
  44×44, «Editar cliente» del expediente queda **dentro** de la pantalla y se puede tocar, la página
  no se desplaza en horizontal, las pestañas no se montan una sobre otra y su fila se puede
  arrastrar, y el área táctil ampliada está activa.
- **5 aserciones a 1280×900** para comprobar que el escritorio no cambió: la tabla conserva sus 7
  columnas, la ✕ vuelve a 36px, las pestañas del expediente siguen en rejilla de 3 iguales (229px
  cada una), los 3 botones del pie siguen en una sola fila, y el área táctil ampliada **no** se
  activa con ratón.
- Nota de la prueba: una aserción marcó falla y era mía — tomaba los «últimos 3 botones» del
  diálogo, y uno de ellos era la ✕ de la cabecera. El pie siempre estuvo en una sola fila.

---

## 9.22 · Overhaul FASE 9 — Sistema de diseño y rendimiento (Paso 23)

> «Hoy nadie lo nota porque la base está casi vacía. El costo de este diseño es exactamente
> proporcional al éxito de la migración.» Y en paralelo: el proyecto se construyó a cuatro manos y
> se notaba — había tres formas de dibujar la misma tarjeta y cinco de pintar «Activo».

### Lo que se descarga al abrir la app: la mitad

Las nueve páginas se importaban de forma estática y no había **ni un** `React.lazy` ni un `import()`
dinámico en todo el proyecto. Todo el que abría el login se bajaba `xlsx` (882 KB) y `jspdf`
(344 KB) aunque nunca fuera a exportar nada.

- `reportService.ts` se partió en dos: la **cara pública** (que no importa jspdf ni xlsx) y
  `reportExporters.ts`, el motor, que se trae con `import()` **en el momento del clic**.
- Las nueve páginas pasan a `lazy()`. Login se queda estático a propósito: es la primera pantalla
  y pedirla en un segundo viaje solo retrasaría lo único que se va a ver.
- `vite.config.ts` gana `manualChunks`: Firebase y React viajan en archivos propios, que no
  cambian cuando cambia el código de KOTAN y por tanto se quedan en la caché del navegador.

| | Antes | Después |
|---|---|---|
| Descarga inicial | 2,149 kB · **644 kB gzip** | 1,101 kB · **~326 kB gzip** |
| Chunk principal | 2,096 kB (todo junto) | 145 kB de app + 626 firebase + 245 react |
| jspdf + xlsx | en el bundle inicial | 712 kB en un archivo aparte, solo al exportar |

El piso que queda es Firebase (626 kB): `AuthContext` necesita auth y firestore desde el primer
render, así que diferirlo exigiría un refactor de todos los servicios. Queda anotado, no hecho.

### Listas por tandas

~57 nodos DOM por fila × 1,500 vehículos = ~85,000 nodos, cuando Lighthouse ya marca error a
partir de 1,400. Sin librería de virtualización (el proyecto no agrega dependencias): el hook
**`usePaginacion`** pinta 100 filas y el componente **`FilaMostrarMas`** ofrece la siguiente tanda
o la lista completa. Aplicado a las siete listas largas (Clientes, Vehículos, Finanzas ×2,
Inventario, Mantenimientos y Reportes).

Lo importante: **filtros y búsqueda siguen trabajando sobre el total**, no sobre lo pintado — se
verificó con una lista de 250 donde el filtro «1» encuentra las 133 que lo contienen aunque solo
100 estuvieran en pantalla. «Mostrar todos» existe a propósito, para poder buscar con Ctrl+F o
imprimir. Nota conocida: una escritura de cualquier usuario reinicia el «mostrar más», porque el
snapshot cambia la identidad del arreglo.

### El mapa dejó de parpadear

El efecto dependía de arreglos cuya identidad cambia con **cada** snapshot de Firestore: cualquier
escritura a cualquier cliente disparaba 500 destrucciones, 500 creaciones y un `fitBounds` que
devolvía el mapa a su encuadre original mientras la persona lo estaba navegando.

Ahora los marcadores se **reconcilian** por id de cliente: se quitan solo los que ya no están, se
actualizan en sitio los que cambiaron (comparando una firma: posición, nombre, número de unidades)
y se crean solo los nuevos. El listener del clic se crea **una vez** y lee los datos frescos del
`Map`, no de un closure viejo. Y el encuadre automático corre una sola vez.

`src/types/google-maps.d.ts` creció con `setPosition`, `setTitle`, `setLabel` y
`event.clearInstanceListeners` — se sigue sin instalar `@types/google.maps`.

### Geocodificación: de 100-200 s en serie a un lote con freno

`for…of` con `await` uno por uno, sin backoff, sin memoria de los fallos, y nada impedía volver a
pulsar el botón. Ahora corre de 4 en 4, muestra el avance («Ubicando… 37 de 122»), y **se detiene
sola** si Google responde `OVER_QUERY_LIMIT` / `REQUEST_DENIED` en vez de seguir gastando llamadas.

El arreglo de fondo está en `clienteService`: `resolverCoordenadas` marcaba `geocodeFallido`
**tanto** cuando la dirección no existía como cuando fallaba la llamada. Eran dos cosas distintas
metidas en una sola marca, y por eso el reintento masivo no podía saltarse nada. Ahora un fallo de
red o de cuota se propaga (y no escribe nada), y solo la dirección irresoluble se marca. La
pantalla lo aprovecha: reintenta primero las que nunca se intentaron.

Al guardar un cliente se sigue tragando todo, como siempre: que no se pueda geocodificar jamás
debe impedir dar de alta a alguien.

### La compresión ya no congela la pestaña

El bucle no tenía ningún `await`, así que corría entero en una sola tarea (~100-200 ms normalmente,
hasta ~900 ms si agotaba los ocho intentos) y el spinner —que es CSS— seguía girando disimulando el
bloqueo. Ahora cede el hilo entre intento e intento.

### La regla de sombra que anulaba todas las sombras

La sombra verde de `index.css` se emitía **fuera de `@layer`**, así que en el CSS compilado quedaba
después de `.shadow-sm`, `.shadow-md`, `.shadow-lg` y `.shadow-2xl`, y a igual especificidad gana
la última: el `shadow-sm` de `Card` no se pintaba nunca y la píldora KPI seleccionada había perdido
su señal de elevación. Su selector, además, era por subcadena (`[class*="rounded-xl border"]`), así
que dependía del orden en que se hubieran escrito las clases y le ponía halo verde de marca a los
cuadros de alerta y de borrado.

La regla se retiró. El tinte verde pasó a ser el **valor** de la escala `boxShadow` en
`tailwind.config.js`, así que cada utilidad vuelve a funcionar y a distinguirse de las demás.
De paso, `shadow-xs` —que el proyecto usaba en 6 sitios y **no existe en Tailwind v3**, o sea que
no hacía nada— ahora existe.

### El verde KOTAN es por fin el color primario

`--primary` seguía siendo el azul marino casi negro del scaffold de shadcn: el botón principal, el
link activo del sidebar y la barra del dashboard salían negros, y la marca vivía fuera del sistema
(como `--success`, como `#00C04B` literal en 18 sitios y como la paleta `emerald-*`).

No se usó el `#00C04B` exacto para `--primary`, y la razón es medible: sobre blanco da **2.43:1**,
tanto como color de texto como de fondo con texto blanco — reprueba AA en los dos sentidos. El
primario es el **mismo tono (143.4°) al 26% de luminosidad**: 4.77:1, verificado en navegador. El
`#00C04B` exacto sigue disponible como token **`brand`** para lo decorativo (halos, bordes, el
logo), donde el contraste no es un requisito. En tema oscuro el primario sí va brillante, con el
texto del botón en oscuro.

### Tokens de capas, movimiento y elevación

`index.css` tokenizaba los colores y `--radius`, y nada más. Se agregaron a `tailwind.config.js`
la escala de elevación (arriba), tres duraciones (`rapida` / `normal` / `lenta`), una curva
(`kotan`) y una **escala de capas**: `nav` 40 · `overlay` 50 · `modal` 60 · `popover` 70 ·
`toast` 80. Antes el fondo oscuro del modal y el modal compartían `z-50` y solo funcionaba por el
orden del DOM: cualquier reordenamiento habría puesto el fondo negro encima del modal sin aviso.
Verificado: modal 60 > fondo 50, y el desplegable dentro del modal 70 > 60.

### Una sola altura de campo y un solo badge de estatus

El alta de clientes definía su propio `CAMPO_CLS` con altura propia y el resto de la app usaba el
`Input` por defecto, 4px más bajo. Ahora la altura vive en `input.tsx` y `select.tsx` —**44px en
móvil, 40 en escritorio**, coherente con los objetivos táctiles de la fase 8— y los seis filtros
que fijaban `h-9` a mano la heredan.

`BadgeEstatus` reemplaza tres de las cinco maneras de pintar «Activo» (Clientes, Vehículos,
Usuarios), con tres tonos semánticos —`activo` / `atencion` / `inactivo`— y el punto pintado con
tokens del sistema en vez de `emerald-500` y `amber-500` sueltos.

### Lo que NO se hizo, a propósito

- **Unificar las tres tarjetas KPI** y las ~103 apariciones de `emerald-*`: es un refactor visual
  ancho, sin ningún error detrás, y el riesgo de romper contrastes puntuales supera la ganancia.
  Queda para el pulido de la fase 10.
- **Los doce niveles de tamaño de texto** (88 arbitrarios): mismo criterio.
- **Diferir Firebase**: exigiría cambiar todos los servicios.

### Verificación

- `tsc -b` con `strict`: **0 errores**. `npm run build`: **✓ built in 2.65s**. `oxlint`: **0
  errores**, 26 avisos, **ninguno nuevo de esta fase** (todos de las dos categorías que el proyecto
  ya arrastraba).
- **15 aserciones en navegador real:** `shadow-sm` de `Card` vuelve a pintarse y ya se distingue de
  `shadow-lg`, conservando el tinte verde; el botón primario es `rgb(0, 133, 52)` y da **4.77:1**
  con texto blanco; el campo compartido mide 40px; de 250 filas se pintan 100 más la fila de
  control; «Mostrar 100 más» lleva a 200 y «Mostrar los 250» pinta todo y quita el control; al
  filtrar se vuelve a la primera tanda y **el filtro encuentra las 133 filas con «1» aunque solo
  100 estuvieran pintadas**; cuando el resultado cabe (89) el control desaparece; el modal (60) va
  sobre su fondo (50) y el desplegable (70) sobre el modal. Cero errores de página.
- Nota de la prueba, **tercera vez**: dos aserciones marcaron falla y las dos eran aritmética mía
  (supuse 137 filas con «1» y esperaba el control donde el resultado ya cabía). El código estaba
  bien. Antes de tocar código hay que recalcular lo que la prueba espera.

---

## 9.23 · Overhaul FASE 10 — Accesibilidad, animación y pulido (Paso 24)

> «Los cimientos semánticos están bien; falta casi toda la capa ARIA y el contraste no aguanta en
> tema claro.» Esta fase cierra el overhaul de diez pasos.

### Borrar una evidencia era imposible con el dedo

El botón cubría la miniatura entera con `pointer-events-none` + `opacity-0` y solo aparecía al
pasar el ratón. En celular **no existía**: el técnico no podía borrar una foto mal tomada ni
enterarse de que se podía. Con teclado sí recibía foco y ENTER sí lo activaba — o sea, se estaba a
una tecla de borrar una evidencia sin ver absolutamente nada.

Ahora es una insignia de 28px en la esquina, **siempre visible**, con `aria-label` que nombra la
evidencia («Eliminar INE frente»). De paso arregla el problema inverso: la miniatura vuelve a ser
clicable en toda su superficie, que era una molestia detectada en la fase 8.

### Contraste: se calculó, no se estimó

Once pares no pasaban AA. El peor, y el más caro: `text-warning-foreground` es **blanco puro** y
está pensado para ir sobre `bg-warning`, no sobre el fondo de la página — así que **los períodos
vencidos por vehículo se pintaban en blanco sobre blanco** (1.02:1). Es el único lugar de toda la
app donde se listan, y al desplegar el estado de cuenta la fila quedaba en blanco.

La regla que se adoptó, la misma del verde primario de la fase 9: **en tema claro, color oscuro con
texto blanco; en tema oscuro, color vivo con texto oscuro**. Así el mismo token sirve como fondo
*y* como color de texto, que es exactamente donde estaba el enredo.

| Par | Antes | Ahora |
|---|---|---|
| Badge «Activo» (claro) | 2.44:1 | **4.77:1** |
| Badge «Atrasado» (claro) | 3.00:1 | **4.61:1** |
| Períodos vencidos por vehículo | **1.02:1** | **4.61:1** |
| Botón «Eliminar definitivamente» (claro) | 3.59:1 | **5.83:1** |
| Títulos de diálogos de borrado (oscuro) | 2.00:1 | **4.85:1** |
| Badges «Activo» (oscuro) | 1.95:1 | **10.24:1** |
| Borde de campo (claro) | 1.30:1 | **3.18:1** |
| Anillo de foco (claro) | 2.44:1 | **4.77:1** |
| Rótulos de sección del menú | 2.09:1 | **4.86:1** |

`--border` (decorativo: tarjetas, separadores) y `--input` (el único indicio de dónde termina un
campo, al que WCAG 1.4.11 sí le exige 3:1) se separaron: antes eran el mismo valor y un campo vacío
era un rectángulo verde pálido casi imperceptible. El anillo de foco además pasó de 1px a 2px con
separación: con 2.44:1 y un pixel, en la pantalla de una oficina no se veía nada.

El elemento resaltado de un menú se distinguía a **1.10:1** — al navegar con flechas no se veía cuál
estaba seleccionado. Ahora lleva un anillo interior con el color de foco del sistema.

### Nombres accesibles: de 0 a 19

`aria-label` = **0** en todo el proyecto. Cuatro botones no tenían nombre de ninguna clase (copiar
RFC, copiar CURP, limpiar búsqueda ×2) y otros nueve dependían solo de `title`, que en móvil no se
muestra nunca.

Un detalle que vale la pena: los botones «Expediente» usaban `<span className="hidden sm:inline">`,
que es `display:none` en celular — o sea que **en el teléfono el botón se quedaba literalmente sin
nombre**. Ahora es `sr-only sm:not-sr-only`: se ve igual y se anuncia siempre.

### El parpadeo más visible del proyecto

`animate-in` de tailwindcss-animate **no fija `animation-fill-mode`**. Durante el `delay-*` el
elemento está en su estado natural —opaco, en su sitio—, al cumplirse el retraso salta al fotograma
0 (`opacity:0`, desplazado) y recién ahí anima: el contenido se ve, desaparece y vuelve a entrar. El
alta de clientes destellaba entera y luego se reconstruía por partes.

Se arregló **una vez en `index.css`** y no en cada uso, para que no vuelva con el próximo
`animate-in` que alguien escriba. Solo agrega una propiedad que el plugin nunca declara.

### Movimiento

- **`prefers-reduced-motion`**: cero coincidencias en todo el proyecto. Quien activa «Reducir
  movimiento» —normalmente por mareo, migraña o vértigo— recibía igual las órbitas del login, los
  pulsos permanentes y el menú de 500 ms. Ahora se apagan animaciones y transiciones, **con una
  excepción deliberada: el spinner**, que es la única señal de que algo está trabajando; se conserva
  a 1.6 s. El desplazamiento suave se pide desde JavaScript, así que también se pregunta ahí
  (`utils/movimiento.ts`).
- **Curva**: las 22 animaciones corrían con la `ease` nativa, que arranca y termina lento. Ahora
  todas declaran `ease-out`, que frena al final y da sensación de respuesta inmediata.
- **Movimiento infinito decorativo**: `animate-ping` permanente junto a «Escáner activo» —que
  siempre está activo— y `animate-pulse` sobre el punto de «Activo», que es un estado estable, no
  una actividad (y en la tabla de vehículos pulsaban N filas a la vez). Fuera.
- **La barra de progreso** animaba `width`, que recalcula el layout en cada fotograma. Ahora es
  `transform: scaleX()` con origen a la izquierda: se queda en el compositor.
- El panel lateral abría en 500 ms y cerraba en 300 — asimétrico y fuera de la banda de 150-300.
  Ahora 200/200.

### Teclado y estructura

- **Enlace «Saltar al contenido»**, invisible hasta que recibe foco: en Inventario eran ~18
  tabulaciones para llegar a la primera fila.
- **Foco al cambiar de módulo**: se quedaba donde estaba —normalmente en un enlace del menú— y el
  lector seguía leyendo ahí mientras la pantalla ya había cambiado por completo. Ahora se mueve al
  contenido, lo que además lleva el scroll arriba. La primera carga se ignora a propósito.
- **Jerarquía de encabezados**: `CardTitle` era `<h3>` sin ningún `<h2>` en medio; ahora es `<h2>`.
  Y el `<h1>` del Login vivía en el panel decorativo, que está oculto en móvil — la pantalla de
  entrada se quedaba sin encabezado de primer nivel en el celular. Ahora el `<h1>` es el nombre del
  sistema, que se ve siempre.

### Lo que NO se tocó, y por qué

Los landmarks, los `alt` de las 8 imágenes, el `lang="es"`, los `DialogTitle` y los 25 `sr-only` ya
estaban bien: el audit lo marcó explícitamente como «correcto, conviene no romperlo». No se tocaron.

### Verificación

- `tsc -b` con `strict`: **0 errores**. `npm run build`: **✓ built in 3.62s**. `oxlint`: **0
  errores**, 26 avisos, ninguno nuevo.
- **17 aserciones en tema claro**, con el contraste **calculado en el navegador sobre los colores ya
  resueltos**, no estimado: los cinco pares críticos pasan AA, el borde del campo da 3.18:1, el
  anillo de foco 4.77:1, el botón de borrar evidencia es visible sin ratón y tiene nombre, la
  miniatura vuelve a ser clicable en su centro, el primer TAB llega al enlace de salto y lo hace
  visible (1px → 164px), no hay saltos de nivel en los encabezados, `animate-in` declara
  `fill-mode: both` y `cubic-bezier(0, 0, 0.2, 1)`, y con «reducir movimiento» las animaciones bajan
  a 0.00001 s mientras el spinner se mantiene en 1.6 s.
- **5 aserciones más en tema oscuro**: badges 10.24:1 y 9.38:1, títulos de borrado 4.85:1, botón
  destructivo 4.95:1, borde de campo 3.73:1.
- Nota de la prueba, **cuarta vez**: dos aserciones marcaron falla y las dos eran de la prueba —
  una leía la primera capa del `box-shadow` (el `ring-offset` blanco) en vez del anillo, y la otra
  medía el TAB partiendo de un foco que ya estaba a media página. El código estaba bien las dos
  veces.

---

## 9.24 · Cierre del overhaul: revisión de todo lo que el plan dejaba pendiente (Paso 25)

Con las diez fases hechas, se releyó **este documento completo** buscando cada «Pendiente» y cada
«falta», y se comprobó **contra el código actual** cuáles seguían siendo ciertos. Cuatro ya no lo
eran y se corrigieron arriba, en su sitio: el CRUD de inventario (fila 4 del plan), el plan Blaze
(§9.2), el traspaso de GPS (§9.5) y los dos botones «Editar cliente» (§9.11).

Esto es lo que **de verdad** queda.

### A. Fuera del código — solo lo puede hacer el dueño del proyecto

0. **Publicar `firestore.rules`** (añadido en §9.26): trae una excepción acotada para que cada quien
   pueda sellar su propio `ultimoLogin`. Sin publicarla, la columna «Último acceso» muestra un guion
   para todos menos los Admin — nada más se rompe.
1. **Rotar la clave de Google Maps / Vision en GCP.** La vieja sigue siendo válida y sigue dentro
   del bundle publicado. Al rotarla: restringir por API y por referente HTTP, y poner alerta de
   presupuesto. **Es el único punto con costo real abierto.**
2. **Verificar los 7 secretos del repositorio** en GitHub (Settings → Secrets and variables →
   Actions).
3. **Decidir el rol de IAM** que permitiría a las reglas de Storage leer Firestore (§9.2). Sin
   prisa: la versión publicada ya cierra el bucket sin necesitarlo.
4. **Commitear el overhaul.** Los 24 pasos viven como cambios sin commitear; el último commit del
   repositorio sigue siendo el del rediseño del Login.

### B. Funcionalidad que este documento promete y todavía no existe

| # | Qué falta | Dónde se prometió | Tamaño |
|---|---|---|---|
| 1 | ~~Escanear con la cámara del celular.~~ **Hecho** — ver §9.25. | §4 | ✅ |
| 2 | ~~Traspaso directo de un GPS entre vehículos.~~ **Hecho** — ver §9.26. | §9.5 | ✅ |
| 3 | ~~Estado de cuenta imprimible por cliente.~~ **Hecho** — ver §9.26. | §9.8 | ✅ |
| 4 | ~~`ultimoLogin` nunca se escribe.~~ **Hecho** — ver §9.26. Ojo: necesita publicar la regla nueva de `/usuarios`. | §9.7 | ✅ |
| 5 | **Los permisos por módulo son visibilidad, no permisos de acción.** Un Técnico con «Clientes» habilitado ve la lista, pero al intentar escribir recibe el error crudo de Firestore en vez de un mensaje que explique por qué no puede. | §9.7 | Chico |
| 6 | ~~Quitar la foto de perfil de un cliente.~~ **Hecho** — ver §9.26. | §9.9 | ✅ |
| 7 | **Facturación solo mensual.** No hay cuotas quincenales ni anuales, ni recargos automáticos por pago tardío. | §9.8 | Grande |
| 8 | **La heurística de OCR de la INE nunca se probó con credenciales reales.** Quedó escrita con criterio de «mejor esfuerzo»; el primer uso en campo hay que mirarlo con calma. | §9.9 | Verificación |

### C. Deuda técnica que el overhaul decidió no pagar, con su motivo

- **Tres implementaciones de tarjeta KPI, ~103 usos de `emerald-*` y doce tamaños de texto**
  (§9.22): refactor visual ancho, sin ningún error detrás, con riesgo de romper contrastes puntuales.
- **Firebase en la descarga inicial** (626 kB, la mitad de lo que se baja al abrir): `AuthContext` lo
  necesita desde el primer render; diferirlo exigiría refactorizar todos los servicios.
- **Virtualización real de listas**: se resolvió con tandas de 100 sin dependencias nuevas (§9.22).
  Con 3,000 filas y «Mostrar todos», la pantalla sigue pudiendo tardar.
- **Unificar los dos expedientes** sobre un mismo esqueleto y **deduplicar las cinco copias del
  diálogo de borrado**.
- Una escritura de cualquier usuario **reinicia el «mostrar más»** de las listas, porque el snapshot
  cambia la identidad del arreglo (§9.22).

### D. Ya no aplica

La carpeta `_to_delete/` que arrastraba el proyecto **ya no está** en la raíz.

---

**Recomendación.** De todo lo anterior, lo único que cambia el trabajo diario de alguien es **B1, el
escaneo con la cámara del celular**: es la pieza que le falta al técnico en campo, la librería ya
está instalada (cero dependencias nuevas) y encaja exactamente con lo que se acaba de arreglar en
la fase 8. Lo demás son remates o decisiones de negocio.

---

## 9.25 · Escanear con la cámara del celular (Paso 26)

> El pendiente más viejo del proyecto: la sección 4 lo anotaba desde el paso 1 —«Respaldo con
> cámara móvil: pendiente»— y `html5-qrcode` llevaba instalado desde entonces con **cero usos**.

Hasta ahora el IMEI solo se podía capturar de dos formas: con pistola lectora USB o escribiéndolo a
mano. El técnico en campo trabaja con el teléfono en la mano, junto al vehículo, que es justo el
escenario que la fase 8 acababa de arreglar en todo lo demás.

Nuevo componente **`src/components/scanner/CamaraEscaner.tsx`**, disponible en dos sitios:

- **Recepción de inventario** (`InventoryIntakePage`): botón «Escanear con la cámara» junto al
  lector. Lee **en cadena** —sin cerrarse entre equipo y equipo— porque el flujo real es «me llegó
  una caja de veinte». Cada lectura entra por el mismo `handleScan` que la pistola: las mismas
  validaciones, el mismo beep, el mismo control de duplicados.
- **Alta de un GPS suelto** (`GpsFormDialog`): botón de cámara junto al campo de IMEI; al leer,
  llena el campo y se cierra.

### Tres cosas que las pruebas encontraron y que habrían llegado a campo

**1. El `qrbox` que hacía que nunca leyera un código de barras.** La configuración «bonita» —un
recuadro de guía— recorta la zona que se decodifica. Un QR es cuadrado y un código de barras de
IMEI es largo y bajo: ninguna caja fija sirve para los dos. Con recuadro, la cámara se veía
encendida y **no leía nunca**. Se decodifica el fotograma completo.

**2. La resolución de decodificación, que es la del CSS y no la de la cámara.** `html5-qrcode`
dibuja el fotograma en un canvas del tamaño **del elemento**, medido en píxeles de CSS. En un
teléfono el diálogo mide ~380 px, así que un CODE_128 de 15 dígitos (~210 módulos) quedaba a
**1.5 px por módulo** y era indecodificable. El QR sí pasaba, por tener muchos menos módulos — o
sea que probando solo con QR el problema no aparece.

La solución: el visor se maqueta a **1280 px de ancho lógico** y se encoge con `transform: scale()`,
que no cambia `clientWidth`. La persona ve un recuadro del tamaño del diálogo; el decodificador ve
HD. La escala se recalcula con un `ResizeObserver`. Detalle a recordar: la envoltura con el
`absolute` y la escala tiene que ser **un div propio**, porque la librería le pone
`position: relative` a su contenedor y se llevaría el `absolute` por delante — cuando eso pasaba, el
visor de 1280 px estiraba el diálogo entero.

**3. El regaño por sostener el equipo.** La librería avisa en cada fotograma que decodifica, unas
diez veces por segundo. Sin control, dejar el GPS quieto frente al lente disparaba el mismo código
otra vez y el lote respondía «ya fue escaneado en este lote»: un reclamo por algo que la persona no
hizo. Ahora hay antirrebote por tiempo **y** memoria de lo ya leído en la sesión, que se avisa en el
panel sin sonido de error.

### Otros detalles del diseño

- **`import()` dinámico.** La librería pesa 369 kB; meterla en el paquete inicial habría deshecho la
  mitad de lo que ganó la fase 9. La descarga inicial sube de 1,101 a **1,103 kB** — dos kilobytes,
  el componente. Los 369 kB solo viajan cuando alguien abre la cámara.
- **Origen seguro.** El navegador solo entrega la cámara en `https://` o `localhost`. Es la causa
  número uno de «no funciona» al probar desde el celular contra la IP de la computadora, así que se
  detecta antes de intentar y se explica con esas palabras.
- **Linterna**, cuando el equipo la expone: en un estacionamiento de noche o bajo el tablero es la
  diferencia entre leer la etiqueta o no.
- **Se suelta la cámara al cerrar** y al desmontar. Un lector que deja la cámara encendida es un
  teléfono con el led prendido y la batería bajando.
- El diálogo se dibuja en `z-toast` porque puede abrirse **dentro** del alta de un GPS; para eso
  `DialogContent` acepta ahora `classNameFondo`, que sube también el fondo oscuro. Sin eso los dos
  modales empataban en `z-modal` y solo funcionaba por el orden del DOM.

### Verificación

- `tsc -b`: **0 errores**. `npm run build`: ✓, con `html5-qrcode` en su propio archivo de 369 kB
  que no entra en la carga inicial. `oxlint`: **0 errores**, 27 avisos (uno nuevo, del mismo patrón
  `set-state-in-effect` que usan los 26 formularios del proyecto para reiniciarse al abrirse).
- **6 aserciones por formato, contra una cámara falsa de Chromium** alimentada con un video
  generado a partir de un **QR** y de un **CODE_128** reales, ambos con el IMEI `865123045678901`:
  se detecta la cámara, arranca el visor, **decodifica y entrega el código**, el antirrebote deja
  una sola lectura en cinco segundos con el código fijo frente al lente, el diálogo no se desborda a
  390 px, y al cerrar no queda ningún `<video>` vivo. Cero errores de página.

---

## 9.26 · Los cuatro remates de la lista §9.24 (Paso 27)

Los cuatro puntos «chicos» que quedaban en la lista B. Ninguno era una función nueva de fondo: en
tres de los cuatro, la lógica ya estaba escrita y lo que faltaba era el camino para llegar a ella.

### Traspaso directo de un GPS entre vehículos

`traspasarGpsAVehiculo` existía en `gpsService.ts` desde el paso 6, con su transacción y su
validación de «el vehículo destino no debe traer otro GPS»… y **ninguna pantalla la llamaba**. Mover
un equipo de una unidad a otra obligaba a desmontarlo a stock y volverlo a instalar: dos operaciones
y **dos eventos en la bitácora para un solo movimiento físico**.

Ahora el diálogo de GPS de Vehículos, cuando la unidad ya trae equipo, ofrece —además de
«Quitar GPS»— un selector con los vehículos que **hoy no tienen ninguno** y un botón «Traspasar».
La lista la arma `VehiclesPage`, que es quien ya tiene los datos cargados; se excluyen el propio
vehículo y los inactivos. Confirma antes, como todo lo que mueve inventario físico, y deja **un
solo** evento `TRASPASO_VEHICULO`.

### Estado de cuenta imprimible

Reportes exportaba la bitácora cruda de pagos —quién pagó qué y cuándo— pero lo que de verdad se le
manda a un cliente o se lleva a una junta —**quién debe, cuántos meses y qué unidades**— solo existía
dentro de la pantalla de Finanzas, sin forma de imprimirlo ni enviarlo.

Nueva pestaña **Estado de cuenta** en `/reportes`, con las columnas Cliente · Empresa · Unidades ·
Estatus · Meses de atraso · Adeudo · Detalle por unidad, y con el detalle desglosado
(«AAA-111: jun 2026, jul 2026, ago 2026»). Filtra por atrasados / al corriente / todos —abre en
**atrasados**, que es a lo que se entra— y muestra la suma de lo que se debe con los filtros
puestos.

No recalcula nada por su cuenta: usa el mismo `calcularResumenFinanzas` que el Dashboard y
Finanzas, así que los tres números siempre cuadran entre sí.

### El último acceso

`ultimoLogin` estaba en el tipo `Usuario` y se creaba en `null`, pero **nada lo escribía nunca**: si
alguien lo hubiera puesto en la tabla, habría mostrado un guion para siempre. Ahora se sella al
iniciar sesión, **sin esperar la escritura y sin propagar el error**: si falla, lo peor que pasa es
que la columna muestre un guion; bloquear la entrada por un dato informativo sería mucho peor.

Y se le dio uso: la tabla de Usuarios tiene ahora columna **«Último acceso»** (visible de tablet en
adelante; en móvil se sigue mostrando solo Nombre · Estatus · Acciones, y los índices del ocultado
por `nth-child` se recorrieron para la columna nueva).

> **Necesita publicar reglas.** `/usuarios` solo admitía escritura de un Admin, así que un Operador
> o un Técnico no podría sellar su propio acceso. Se agregó a `firestore.rules` una excepción
> acotada: cualquiera puede actualizar **su propio** documento **y solo el campo `ultimoLogin`**,
> con `affectedKeys().hasOnly(['ultimoLogin'])` — no abre la puerta a cambiarse el rol ni a
> reactivarse la cuenta. **Mientras esa regla no se publique en la consola, la columna seguirá
> mostrando un guion para todos menos los Admin**, sin ningún otro efecto.

### Quitar la foto de perfil

Reemplazarla siempre se pudo —volver a escanear la INE o subir otra— pero **quitarla no había
forma**, así que una foto equivocada se quedaba para siempre. Y aquí el servicio también sabía
hacerlo: `setFotoPerfilCliente(id, null)` ya borraba los campos del documento padre **y** el
original de la subcolección, en batch. Faltaba el botón. Ahora aparece junto a «Cambiar foto» cuando
hay una, con confirmación que avisa que no hay papelera.

### Verificación

- `tsc -b`: **0 errores**. `npm run build`: ✓. `oxlint`: **0 errores, 27 avisos, ninguno nuevo** —
  el reinicio del selector de destino se hace en `onOpenChange` y no en un efecto justamente para
  no agregar uno.
- **11 aserciones en navegador real.** Las del estado de cuenta comparan la fila **completa** contra
  el valor esperado, calculado con el mismo `Intl` del navegador para que un cambio de locale no
  produzca una falla falsa: un vehículo que cobra desde mayo, con hoy en agosto y **mayo pagado**,
  debe `jun, jul, ago` = **3 meses × $300 = $900** (`mesesEntre` incluye ambos extremos). El cliente
  cuyo único vehículo no tiene cuota **no aparece nunca**, ni con el filtro en «Todos». En el
  traspaso: el selector solo aparece si hay destinos, «Traspasar» está apagado hasta elegir uno, la
  confirmación nombra IMEI, origen y destino y avisa de la bitácora, y al confirmar se llama a
  `traspasarGpsAVehiculo`.

---

## 9.27 · Un solo lenguaje de formulario para los nueve diálogos (Paso 28)

**Petición:** «arreglemos todos los menús de editar para que se vean más como el segundo menú, o sea
que se vean más consistentes y correctos, fáciles de navegar y autocompletados donde se pueda».
El «segundo menú» era el alta de clientes, rediseñada en el paso 12.

### Qué existía

El alta de clientes había quedado muy por encima del resto: cabecera con insignia, etiquetas en
versalitas, ícono a la izquierda de cada campo, secciones agrupadas y un pie con «Limpiar
formulario». Pero **todo eso vivía dentro de ese archivo**: un `FieldInput` local, dos constantes
`CAMPO_CLS`/`CAMPO_ERROR_CLS` locales y una cabecera escrita a mano. Los otros ocho diálogos seguían
con el aspecto del andamiaje de shadcn: `DialogHeader` pelón, `<Label>` gris, campos sin ícono y un
`DialogFooter` con dos botones.

### Qué se hizo

**`src/components/common/Formulario.tsx`** (nuevo) es esa receta escrita una sola vez:

| Pieza | Qué resuelve |
|---|---|
| `CabeceraDialogo` | insignia + título + descripción + acción opcional a la derecha |
| `CampoFormulario` | etiqueta en versalitas, asterisco de obligatorio, ícono, texto de ayuda y mensaje de error |
| `SeccionFormulario` | `<fieldset>` con fondo tenue para agrupar campos relacionados |
| `PieFormulario` | lo neutro a la izquierda, lo que avanza a la derecha |
| `CAMPO_CLS`, `CAMPO_CON_ICONO_CLS`, `CAMPO_ERROR_CLS`, `SELECT_CLS` | el aspecto de los controles |

Los **nueve** diálogos usan ahora esas piezas: Cliente, GPS, Vehículo, Usuario, Pago, Mantenimiento,
Estatus de GPS, Editar fila de lote y Asignar GPS. El de clientes también: su `FieldInput` local pasó
a ser un envoltorio de tres líneas sobre `CampoFormulario` y sus dos constantes se borraron a favor
de las compartidas (eran idénticas; `duration-200` y `duration-normal` son el mismo valor). Así el día
que cambie el criterio, cambia en un archivo y no en nueve.

**Nada de esto toca validaciones, `id`s, nombres de campo ni lógica de guardado.** Es presentación.
Los errores por campo siguen siendo los de la fase 7 (`useErroresCampo` + `propsInvalido`).

### Tres cosas que solo se vieron al medirlas

1. **`[&_input]:pl-10` nunca llegó al DOM.** El hueco para el ícono se había escrito como variante
   arbitraria de Tailwind y, medido en el navegador, el `padding-left` seguía siendo 12 px: el ícono
   quedaba encima del texto. Se cambió por una clase CSS de verdad, `.campo-con-icono`, que además le
   gana por orden de capa al `px-3` del componente `Input`.
2. **Cuatro clases de Tailwind que no existen.** `h-5.5`, `h-4.5`, `px-4.5`, `p-4.5`: la escala de
   espaciado por defecto no tiene medios puntos arriba de `3.5`, así que esas cuatro declaraciones no
   generaban ninguna regla. Estaban desde el paso 12 sin hacer nada. Corregidas a valores que existen.
3. **La cabecera en el celular.** Título y acción competían por el mismo renglón: en 390 px «Nuevo
   cliente» se partía en dos y su descripción en seis. Ahora la acción baja a su propio renglón en
   móvil y vuelve a la derecha en `sm+`, con el `padding` que la mantiene fuera de la ✕ de 44 px.

### Autocompletado

«Autocompletados donde se pueda» tenía una trampa: en estos formularios **quien captura no es el
titular de los datos**. El autocompletado del navegador ofrecía el nombre, el teléfono y el correo
**del operador** para meterlos en el expediente de un cliente o en la cuenta de un compañero, y basta
un ENTER para aceptarlo. Eso no es autocompletar, es contaminar el padrón. Entonces:

- `autoComplete="off"` en los **7** campos del cliente y en nombre/correo del alta de usuarios (la
  contraseña ya tenía `new-password`, que sí es lo correcto ahí).
- Lo que sí ayuda de verdad: `<datalist>` con **12** colores frecuentes en el campo «Color» del
  vehículo —sigue admitiendo cualquier texto, pero evita «gris», «Gris» y «GRIS» conviviendo—,
  `autoCapitalize="characters"` + `spellCheck={false}` en RFC, CURP, placas y VIN, que se guardan en
  mayúsculas, e `inputMode` numérico o decimal en los **4** campos de cifras, para que el celular
  abra el teclado de números.
- Marca y modelo de vehículo ya se autocompletaban con catálogo desde antes, y el VIN de 17
  caracteres ya rellena marca/modelo/año. No había nada que agregar ahí.

### Un error de fecha que apareció de paso

`MaintenanceFormDialog` abría con la fecha de **`new Date().toISOString()`**, que es UTC. En Comitán
(UTC−6) eso significa que **de las 18:00 en adelante el formulario proponía la fecha de mañana**.
`hoyISO()` existe desde el paso 9 justo para esto y ya lo usaban Pagos y Vehículos; ahora también
Mantenimiento. Las otras cuatro lecturas de `toISOString()` del proyecto **no** tienen el problema:
leen `Timestamp`s que se escriben a mediodía local a propósito, y a mediodía el día en UTC es el
mismo.

### Verificación

- `tsc --noEmit`: **0 errores**, en el contenedor y en la copia del equipo. `npm run build`: ✓.
  `oxlint`: **27 avisos, los mismos de antes, ninguno nuevo**.
- **27 aserciones en navegador real**, sobre los diálogos rediseñados: que las etiquetas siguen
  enfocando su campo al hacer clic (que es lo que prueba que `id`/`htmlFor` no se rompieron), que el
  IMEI de lote en blanco sigue apagando el botón, que `aria-invalid` y `aria-describedby` siguen
  apuntando al mensaje de error, que «Traspasar» sigue apagado hasta elegir destino, que el hueco del
  ícono mide 40 px y que el color sigue siendo texto libre pese al `datalist`.
- Capturas a **1280 px y 390 px** de los nueve diálogos, más una en **modo oscuro**, y recorrido de
  tabulación: el foco entra en el primer campo, recorre el formulario y vuelve al principio sin salir
  del diálogo.

### Lo que quedó fuera a propósito

`IneScanButton.tsx` está **distinto** entre la copia del equipo (la del último commit) y la del
contenedor (una versión posterior, sin los `props` `variant`/`showDescription` y con el botón de
ancho completo). No se tocó: las dos funcionan, no es parte de este paso y no puedo determinar cuál
es la buena sin preguntar.

---

## 9.28 · La línea del diálogo, el resplandor del botón y la pastilla que se desliza (Paso 29)

Tres peticiones seguidas, todas de aspecto, **ninguna dependencia nueva**.

### 1. «Esas líneas que salen cuando agregamos cualquier cosa nueva»

`DialogContent` es a la vez la tarjeta redondeada **y** el elemento que hace scroll
(`overflow-y-auto`). En Windows, Chrome pinta ahí una barra clásica de 15 px con pista gris: esa
franja corre de arriba abajo por dentro de la tarjeta, **corta las esquinas redondeadas** y deja una
línea vertical junto al contenido. Salía en los nueve diálogos, siempre que el formulario no cabía
de una — o sea, casi siempre.

Arreglo: `scrollbar-width: thin` y `scrollbar-color: <pulgar> transparent` en `index.css`. La pista
transparente es el objetivo: sin ella no hay franja, la esquina vuelve a verse redonda y la línea
desaparece. Queda un pulgar de ~9 px, todavía agarrable con el ratón.

**A propósito NO se usó `::-webkit-scrollbar`:** en cuanto se declara una de esas reglas, Chrome deja
de usar la barra superpuesta de macOS y la vuelve fija, robándole ancho al contenido en un sistema
donde hoy no lo hace. Las propiedades estándar solo cambian el aspecto.

### 2. Resplandor en el botón principal

Rodrigo pegó un componente `tubelight-navbar` de un registro de shadcn. **No se instaló**, por tres
razones: usa `next/link` y esto es Vite + React Router; pide `framer-motion`, ~110 kB nuevos justo
después de que la fase 9 bajara la descarga inicial de 644 a ~326 kB; y es un menú, no un botón. El
efecto en sí es CSS y no necesita nada de eso. Preguntado dónde lo quería, eligió **solo el botón
principal de cada pantalla**.

El variante `default` de `button.tsx` («Guardar», «Crear cliente», «Registrar GPS») ahora lleva halo
verde —más marcado al pasar el ratón, hundido al presionar—, una barrita de luz sobre el borde
superior y `active:scale-[0.985]`. Contorno, secundario y destructivo **no** brillan: si brillaran
todos, no destacaría ninguno. Ni el fondo ni el texto cambian, así que los contrastes de la fase 10
siguen valiendo.

**El error que costó una vuelta.** El resplandor se escribió primero como valor arbitrario:
`shadow-[0_2px_12px_-1px_hsl(var(--brand)/0.55),0_0_0_1px_hsl(var(--brand)/0.14)]`. Compila, pasa
`tsc`, pasa `build`… **y la clase no se genera**: Tailwind lee el `/` como el separador de opacidad y
descarta el candidato, sin avisar. Rodrigo lo notó antes que yo — «no veo los cambios». Ahora son
tres tokens con nombre en `tailwind.config.js` (`resplandor`, `resplandor-fuerte`,
`resplandor-hundido`), igual que se hizo en la fase 9 con la tinta de las sombras.

**Lección, y va repetida:** que el build pase no prueba que la clase exista. Hay que buscarla en el
CSS compilado. Una captura tampoco basta — yo di por bueno un halo que en realidad era el borde
antialiaseado.

El color sale de `--brand` (el `#00C04B` exacto) y no de `--primary`, que en tema claro es el verde
oscuro accesible y sobre blanco daba un halo grisáceo en vez de luz. Los `<Button>` de «Nuevo
cliente» y «Nuevo vehículo» traían una `shadow-sm` propia que por `tailwind-merge` le ganaba a la del
variante: se les quitó.

### 3. La pastilla que se desliza entre pestañas

Antes la pastilla blanca desaparecía de una pestaña y aparecía en la otra. Ahora **viaja**, y cambia
de ancho cuando las pestañas no miden lo mismo. Va en `components/ui/tabs.tsx`, así que salió de una
vez en las **seis** pantallas con pestañas: Finanzas, Recepción de inventario, Mantenimiento,
Reportes y los expedientes de cliente y de vehículo.

- Es un `<span>` colocado con `transform`; sus medidas se escriben como **variables CSS directamente
  en el nodo**. Sin estado de React: cambiar de pestaña no vuelve a renderizar el árbol.
- Se mide con diferencia de `getBoundingClientRect()` y no con `offsetLeft`, para que dé igual el
  relleno de la lista o que esté desplazada — los expedientes la hacen scrollear.
- Un `MutationObserver` sigue el `data-state` de Radix y también `childList`/`characterData`: la
  pestaña de inventario lleva contador («(1)» pasa a «(12)») y al crecer el texto hay que reajustar.
  Un `ResizeObserver` cubre el giro del teléfono y el salto de rejilla en `sm:`.
- El deslizamiento es transición de CSS, así que `prefers-reduced-motion` lo deja instantáneo solo.
- **Red de seguridad:** el botón activo conserva su fondo propio y solo se apaga cuando `tabs.tsx`
  marca `data-medida` en la lista. Si el JS no corriera, la pestaña activa se seguiría viendo.

Radix sigue mandando: él marca el estado, él maneja flechas y foco. Aquí solo se mide.

### Verificación

- `tsc --noEmit`: **0 errores** en contenedor y equipo. `build` ✓. `oxlint`: **27 avisos, ninguno
  nuevo** — la pastilla no usa estado, que es lo que habría disparado otro `set-state-in-effect`.
- **Buscadas en el CSS compilado**, no solo en pantalla: `.shadow-resplandor` y sus dos variantes
  existen; las siete clases `before:*` de la barrita existen; las reglas de `scrollbar-*` y de
  `data-medida` existen.
- **Sombra medida, no mirada:** en reposo `rgba(0,192,75,0.55) 0 2px 12px -1px`; con el ratón encima
  `rgba(0,192,75,0.75) 0 6px 22px -2px`. En oscuro, `rgb(0,214,84)`.
- **Pastilla, en navegador real:** las flechas del teclado siguen cambiando de pestaña y la pastilla
  las sigue; el botón activo queda transparente y sin sombra; la pastilla se reajusta al crecer el
  texto; no intercepta clics. En la lista de rejilla va de `x=4px` a `x=224px`; en la de ancho
  automático, de `4px/110px` a `114px/235px` — o sea que el ancho también se anima.

### Nota

La barra de desplazamiento no se pudo ver aquí: el Chromium sin cabeza del contenedor usa siempre
barras superpuestas de 0 px y no hay bandera que lo cambie. El diagnóstico sí está confirmado (sale
de que el mismo elemento sea la tarjeta redondeada y el contenedor con scroll), pero el antes/después
solo se comprueba en Windows.

**Al actualizar: `tailwind.config.js` cambió, y eso el HMR de Vite no lo recoge.** Hay que reiniciar
`npm run dev` o el resplandor no aparecerá aunque el código esté bien.

### Añadido: la luz de la pastilla, y por qué no se veía en Reportes ni en Mantenimientos

La pastilla se deslizaba, pero le faltaba lo que a Rodrigo le importaba del componente original: la
**barrita de luz con halo** sobre la pestaña activa. Ahora son dos pseudo-elementos de
`.pastilla-pestana` —`::before` el halo, `::after` la barrita—, así que **viajan con ella** sin una
línea más de JS: la pastilla ya se mueve con `transform` y se la llevan puesta. Color `--brand`
(#00C04B), igual que el resplandor del botón.

**Por qué no aparecía justo en esas dos pantallas.** Las listas de Reportes, Mantenimientos y los dos
expedientes viven dentro de un `<div className="overflow-x-auto">` para poder deslizarse en el
celular. Según la especificación de CSS, poner `overflow-x: auto` con `overflow-y: visible` **fuerza
`overflow-y` a `auto` también**: el contenedor recorta arriba, y cualquier cosa dibujada por encima
de la lista desaparece. Por eso el efecto sí se veía en Inventario GPS y en Finanzas —que no llevan
esa envoltura— y no en las dos que Rodrigo señaló. Los cuatro contenedores llevan ahora `pt-3 pb-1`,
que es la holgura mínima medida: **16 px sobre la pastilla**, y el halo pide ~15.

Verificado: la barrita mide 3×32 px en `rgb(0,192,75)` y el halo 48×18 px al 45 % con `blur(7px)`,
ambos presentes en el CSS compilado; al cambiar de pestaña la pastilla viaja de `x=4px/w=157px` a
`x=161px/w=229px` con la luz encima; hay exactamente una luz por lista y no intercepta clics.

### Añadido: por qué la pastilla «se teletransportaba» — y la excepción que se acordó

Rodrigo reportó que la pastilla saltaba de una pestaña a otra sin recorrido. **No era el código.**
Medido con el navegador emulando las dos configuraciones, sobre una copia exacta de
`MaintenancePage` (con `useFiltroEnUrl`, para descartar también que el cambio de URL remontara la
lista):

| `prefers-reduced-motion` | duración | recorrido de la pastilla |
|---|---|---|
| `no-preference` | 200 ms | 4 px → **126** → 161 (se desliza) |
| `reduce` | 0,00001 s | 4 px → **161** → 161 (salta) |

Su Windows tiene apagados los efectos de animación, y desde la fase 10 la app respeta esa
preferencia con un bloque `@media (prefers-reduced-motion: reduce)` que aplasta todas las
transiciones. O sea: la app hacía exactamente lo que se le pidió en el paso 24. De paso, eso también
explica que las animaciones de los diálogos le salieran instantáneas.

**Decisión, consultada con él:** se añade una segunda excepción a ese bloque —la primera es el
spinner— para que la pastilla siga viajando aunque el sistema pida reducir movimiento.

- *A favor:* es un recorrido corto, horizontal, de 200 ms; no es un desplazamiento de página ni un
  parallax, que es lo que de verdad provoca mareo. Sin él, el indicador salta y no se entiende de
  dónde a dónde fue.
- *En contra, y queda escrito:* le quita el control a quien apaga el movimiento a propósito. Si
  alguien del equipo lo reporta, se borran cuatro líneas de `index.css` y la preferencia vuelve a
  mandar.

Verificado que la excepción es **estrecha**: con `reduce` activo la pastilla mide 0,2 s, pero la
transición propia de los botones de pestaña sigue en 0,00001 s. Lo demás sigue congelado.

---

## 9.29 · La app se ve igual en todas las máquinas (Paso 30)

**Petición:** «que se vea en general en cualquier página que haya o donde se use, independientemente
de mis animaciones de Windows y demás, que yo y los demás lo veamos igual como se está diseñando».

### Qué existía

Desde la fase 10 el proyecto respetaba `prefers-reduced-motion` con un bloque que aplastaba **todas**
las transiciones y animaciones. Quien tuviera apagados los «efectos de animación» de Windows —cosa
muy común, y no siempre a propósito— recibía una versión distinta de la app: la pastilla de las
pestañas saltando, los diálogos apareciendo de golpe, el resplandor sin transición. Eso hacía
imposible revisar un diseño en equipo, porque dos personas veían dos apps distintas. Es exactamente
lo que le pasó a Rodrigo en el paso 29.

Además la preferencia se leía en **dos** lugares: el bloque CSS y `src/utils/movimiento.ts`, que
decide el `behavior` del `scrollIntoView` al saltar a un campo con error. Cambiar solo uno habría
dejado la app a medias.

### Qué se hizo

Un **interruptor único**, una clase en el `<html>`:

| | Comportamiento |
|---|---|
| `<html>` (por omisión) | Todo el equipo ve lo mismo: animaciones, transiciones y scroll suave, sin importar el ajuste del sistema |
| `<html class="movimiento-del-sistema">` | La app vuelve a respetar la preferencia de cada quien |

Las reglas de accesibilidad **no se borraron**: siguen completas en `index.css`, solo que detrás de
ese selector. `movimiento.ts` lee la misma clase, así que CSS y JavaScript no se pueden
desincronizar — es un solo lugar el que decide.

### El costo, escrito a propósito

`prefers-reduced-motion` existe porque a algunas personas el movimiento les provoca síntomas reales
—mareo, migraña, vértigo—, no porque les guste menos. Al ignorarla por omisión, la app deja de darles
esa salida. **Lo más pesado del proyecto en ese sentido está en el Login:** las órbitas infinitas, el
`animate-ping` del logo y el barrido de 4 s, que ahora corren siempre y en bucle. Si alguien del
equipo lo reporta, se marca el `<html>` con la clase y todo vuelve atrás sin tocar una regla.

### Verificación

Medido con el navegador emulando **la configuración de Rodrigo** (`prefers-reduced-motion: reduce`)
en los dos modos:

| | Pastilla | Animación del diálogo | Scroll (JS) |
|---|---|---|---|
| Por omisión | se desliza | 0,15 s | `smooth` |
| Con el interruptor | se desliza (excepción del paso 29) | 0,00001 s | `auto` |

`tsc` limpio en contenedor y equipo, `build` ✓, `oxlint` 27 avisos sin novedades. Comprobado también
en el CSS compilado que **no queda ninguna regla de `prefers-reduced-motion` suelta**: las tres van
detrás de `.movimiento-del-sistema`.

---

## 9.30 · Leer la etiqueta del GPS con una sola foto (Paso 31)

**Petición:** «en inventario de GPS quiero que se pueda escanear los tipos de GPS que hay… quiero que
se pueda escanear absolutamente todo con una simple foto».

### Qué existía

Tres piezas sueltas que ya hacían la mitad del trabajo: `plateOcrService` e `ineOcrService`, que leen
una foto con Google Cloud Vision usando la misma `VITE_GOOGLE_MAPS_API_KEY`; `compressImageToDataUrl`;
y el escáner del paso 26, que además de video sabe decodificar un código **desde un archivo**
(`Html5Qrcode.scanFile`), gratis y sin conexión. El alta de un GPS, en cambio, se tecleaba campo por
campo mirando una etiqueta grabada con láser en letra de 2 mm. Un IMEI son quince dígitos: es el
campo más fácil de equivocar del sistema, y equivocarlo es un equipo que nunca reporta.

### Qué se hizo

**`src/services/gpsLabelOcrService.ts`** (nuevo) hace **dos pasadas sobre la misma imagen**:

1. **Código de barras / QR** con `html5-qrcode`. Exacto y sin costo.
2. **Texto** con Vision (`TEXT_DETECTION`), que es lo que además saca marca, modelo y serie, y lo que
   salva las etiquetas sin código.

Si las dos dan IMEI, **gana el del código**: un dígito mal leído en el texto pasa desapercibido,
mientras que un código de barras o no decodifica o decodifica bien. Y el código solo se acepta como
IMEI si son 15 dígitos — los QR de Teltonika traen uno con el número de serie, y ese no debe acabar
en el campo del IMEI.

La heurística del texto, campo por campo:

- **IMEI:** todo tramo de 15 dígitos, quitando los espacios que mete el OCR («359231 038 723 145»).
  Se prefiere el que está pegado a la palabra IMEI —que en las Teltonika va en el renglón de
  arriba—, luego el que cierra con **Luhn**, y si no, el primero. Luhn se usa para **elegir**, no para
  rechazar: hay equipos cuya etiqueta trae un IMEI que no cierra y no es asunto nuestro discutirlo.
- **Serie:** el token pegado a «S/N», que según la marca va antes (Teltonika: «1157933730 S/N»),
  después, o en el renglón siguiente.
- **Marca:** se busca el catálogo `MARCAS_GPS` dentro del texto. «Otro» nunca se propone.
- **Modelo:** primero lo que declara «Model:»; si no, un renglón que sea solo el modelo (el «FMC130»
  grande); si no, cualquier token con esa forma lejos de la dirección del fabricante. Hizo falta
  descartar a mano el código postal **«LT-08105»** de la dirección de Teltonika, que calza con la
  forma de un modelo igual de bien que «FMC130».

En `GpsFormDialog` aparece el botón **«Leer etiqueta»** junto al de la cámara. **Solo llena campos
vacíos** —lo escrito a mano manda siempre, mismo criterio que el escaneo de INE y `decodeVin`— y
muestra un aviso con lo que se llenó para que se revise antes de guardar.

### Verificación

- Parser probado **fuera del navegador** contra el texto de cuatro etiquetas, incluida la foto real
  que mandó Rodrigo:

| Etiqueta | IMEI | Serie | Marca | Modelo |
|---|---|---|---|---|
| Teltonika FMC130 (foto real) | 865124072610753 | 1157933730 | Teltonika | FMC130-MCIB0 |
| Coban (IMEI con espacios) | 359231038723145 | CB2024A9931 | Coban | TK303G |
| Concox | 862205054239457 | 20240517993 | Concox | GT06N |
| Sin etiquetas de campo | 865124072610753 | — | — | FMC130 |

- De punta a punta en navegador real: al entregar una foto, el formulario queda con IMEI, marca
  Teltonika, modelo y serie, y el aviso dice «se llenó IMEI (del código), número de serie, marca,
  modelo». Capturas a 1280 y 390 px.
- `tsc` limpio en contenedor y equipo, `build` ✓, `oxlint` 27 avisos, ninguno nuevo.

### Lo que hay que vigilar

- **Vision se cobra por imagen** (mil gratis al mes, después ~1.50 USD/mil). Es la tercera pantalla
  que la usa.
- **La llave sigue sin rotar en GCP.** Va en el paquete del navegador, y sumar un tercer uso la
  expone más: ese pendiente sube de prioridad.
- La heurística está afinada con **una** etiqueta real (la Teltonika) y tres reconstruidas. Conviene
  probarla con equipos Coban, Sinotrack y Concox de verdad y ajustar con lo que salga.

---

## 9.31 · «Inventario»: rastreadores, consumibles y un libro que cuadra (Paso 32)

**Petición:** renombrar el módulo a «Inventario», dividirlo, y poder llevar también los consumibles
—cable y demás— con la pistola escáner. Rodrigo dejó el análisis abierto: «hazlo de la forma más
óptima para llevar el control de una empresa de GPS».

### El hallazgo que decidió el diseño

Un inventario de esta empresa tiene **dos naturalezas distintas**, y confundirlas es el error clásico:

- **Serializado** (un rastreador): existe *la pieza* con IMEI 865…753. Tiene estado propio e historia
  propia. Un documento por unidad física.
- **A granel** (un cable): a nadie le importa el cable número 47; importa que hay 32 metros y que
  ayer salieron 4. Un documento por *artículo*, con una cantidad.

Meterlos en la misma colección deja documentos con la mitad de los campos vacíos y sin forma de
contar nada. Por eso son colecciones separadas y pestañas separadas.

### Qué se entregó

El módulo pasa a llamarse **Inventario** y tiene tres secciones: **Rastreadores** (lo de antes, sin
cambios de fondo), **Consumibles** (nuevo) y **Recepción** (la entrada masiva con pistola).

Dos colecciones nuevas: `articulos` y `movimientos_inventario`.

**La decisión de fondo: `existencia` nunca se escribe sola.** Todo cambio pasa por
`registrarMovimiento`, que dentro de una **transacción** lee la existencia real, la recalcula y
escribe a la vez el movimiento y el artículo. Si dos personas descargan cable al mismo tiempo,
Firestore reintenta y ninguna lectura se pierde — es el mismo bug de doble cobro que se corrigió en
la fase 3, y no valía la pena repetirlo. Consecuencia deliberada: **no existe** una función «poner la
existencia en N»; un conteo físico se captura como movimiento de AJUSTE y así queda dicho quién contó.

El libro es **inmutable**, igual que la bitácora de GPS: un inventario cuyo historial se puede
reescribir no sirve para responder «por qué tengo 12 y no 15». Un error se corrige con otro
movimiento en sentido contrario.

Otras decisiones que vale la pena tener anotadas:

- **La pistola** funciona sobre la lista: si el código está dado de alta abre su **salida** directo
  —el 90 % de los casos en el almacén—; si no lo conoce, lo deja en la búsqueda para registrarlo.
- **Una salida no puede dejar existencia negativa.** En un almacén real no se saca lo que no está, y
  permitirlo convierte el inventario en adivinanza. El diálogo además **anticipa** con cuánto queda
  antes de guardar.
- **Borrar vs. dar de baja:** un artículo con movimientos no se borra, se da de baja. El diálogo
  anuncia los dos desenlaces posibles antes de confirmar y el aviso final dice cuál ocurrió.
- **Permisos:** un técnico puede **leer** el catálogo y **mover existencia** —eso es descargar
  material en una instalación— pero la regla usa `affectedKeys().hasOnly(['existencia'])`, así que no
  puede tocar nombre, mínimo ni costo. El catálogo lo administra la oficina.

### Verificación

- KPIs calculados a mano contra los datos de prueba y comparados con la pantalla: 4 artículos,
  **2** bajo mínimo, **1** agotado, **54** piezas. El filtro «bajo mínimo» deja exactamente 2 filas.
- El diálogo de salida anticipa 32 − 5 = **27**, y con 999 deshabilita el botón.
- El historial lista los dos movimientos con su saldo resultante («Salida −4, quedaron 32»).
- `tsc` limpio en contenedor y equipo, `build` ✓. `oxlint` pasa de 27 a **30** avisos: son tres
  `set-state-in-effect` de los diálogos nuevos, exactamente el mismo patrón que ya usan los otros
  nueve al reiniciar el formulario cuando cambia `open`.

### PENDIENTE DE RODRIGO — bloqueo real

Las colecciones nuevas nacen **denegadas**: Firestore niega por omisión todo lo que no tenga regla.
`firestore.rules` ya trae las reglas escritas, pero **hay que publicarlas** o la pestaña de
Consumibles solo dará errores de permisos. Es el mismo despliegue que ya estaba pendiente desde la
fase 1 por la excepción de `ultimoLogin`.

### Lo que sigue

**Líneas SIM.** Hoy `simCardNumero`, `simCarrier` y `simIccid` son tres campos sueltos dentro del
documento del rastreador, y eso tiene un hueco de modelo: **una línea sobrevive al equipo**. Cuando
un GPS se daña el chip se pasa a otro, y esa historia se pierde; tampoco se puede preguntar qué
líneas hay libres ni cuánto se paga al mes. La migración sería **aditiva** —los tres campos actuales
se quedan intactos y solo se agrega la referencia—, más un importador único que cree las líneas a
partir de lo ya capturado.

### Añadido: la pistola en consumibles, y qué es «Alta masiva»

**Láser ≠ QR.** Una pistola láser barre una línea y solo lee códigos de **una dimensión**. Un QR es
una matriz de dos: hay que fotografiarlo entero, y eso lo hace un **imager 2D**. Importa aquí porque
en la etiqueta Teltonika del paso 31 **el IMEI está en QR y no hay ningún código 1D**: con una láser
esos equipos no se pueden leer. Para ellos quedan la cámara del celular (paso 26) y la foto de la
etiqueta (paso 31). Para consumibles no hay problema: las cajas traen EAN-13.

**Al disparar sobre algo ya registrado ahora sale su ficha**, no un formulario. Muchas veces el
disparo es justo para consultar cuánto queda, y mandar directo a la salida obligaba a cancelar para
ver la existencia. La ficha muestra nombre, existencia, categoría, ubicación, mínimo y costo, y desde
ahí se elige salida, entrada, conteo o ver movimientos. Si el artículo está agotado, la salida sale
deshabilitada con su explicación.

**Y si el código NO está dado de alta**, se abre el alta con el código ya capturado — un disparo y
solo falta escribir el nombre. Antes se quedaba tirado en la búsqueda.

La sección dejó de llamarse «Recepción», que no le decía nada a nadie —Rodrigo abrió la pestaña y
preguntó qué era—. Ahora es **«Alta masiva»** y la tarjeta explica para qué sirve: cuando llega un
pedido, se dispara a la etiqueta de cada equipo, se revisa la lista que se va armando y se guardan
todos juntos, en vez de abrir el formulario cincuenta veces.

**Verificación.** Cuatro flujos en navegador real, simulando la pistola como lo que es —un teclado
que escribe de golpe y termina en Enter—: código conocido abre la ficha con la existencia correcta;
desde la ficha se salta a la salida del mismo artículo; un artículo agotado deja la salida
deshabilitada; y un código desconocido abre el alta con el código ya puesto.

Nota de método: la primera versión de la prueba mandaba las teclas con `keyboard.press`, y como cada
una viaja por CDP tardaba más de los 40 ms que `useBarcodeScanner` usa para distinguir una pistola de
un humano — el hook reiniciaba el buffer y no pasaba nada. Se despachan los `keydown` desde el propio
navegador, en un solo tick. **Otra vez la falla era de la prueba, no del código.**

---

## 9.32 · Alta de clientes: correo, duplicados y qué pasa al terminar (Paso 33)

Cuatro cosas pedidas por Rodrigo, todas sobre el mismo formulario.

### 1. Sugerencias de dominio en el correo

Capturar un correo a mano, en la calle y junto a un vehículo, es de lo más lento del alta — y casi
siempre termina en media docena de dominios. Escribiendo `juan.perez` aparecen tres botones con los
finales más usados en México y se elige con un toque, sin arrobas ni puntos. Si ya se escribió parte
del dominio, la lista se filtra; si el dominio es propio (`@kotan.mx`), no estorba con nada.

**No es un `<datalist>` a propósito:** en móvil el soporte es irregular, y ahí es justo donde más
falta hace. Son botones normales, siempre visibles. Van con `tabIndex={-1}` para no meter tres
paradas nuevas en el recorrido de tabulación: quien navega con teclado ya está escribiendo el correo
completo. Y se muestran **máximo tres** porque el campo es angosto y cada una ocupa su renglón:
con más, el formulario se empujaba hacia abajo mientras se escribe.

### 2. Duplicados: ahora también por correo, y se pueden abrir

`buscarClientesSimilares` cotejaba teléfono y CURP. Se le agregó el **correo**, que identifica a una
persona igual de bien y —desde que hay sugerencias— se captura mucho más seguido. El correo se guarda
ahora en minúsculas: si no, «Ana@Gmail.com» y «ana@gmail.com» serían dos clientes distintos para la
búsqueda. Limitación conocida: los registros viejos con mayúsculas quedan fuera del cotejo hasta que
se editen, y entonces se curan solos.

El aviso dejó de ser el `ConfirmDialog` genérico. Ahora cada coincidencia es un **botón**: se pulsa y
el expediente de esa persona se abre **encima** del formulario, que se queda tal cual con todo lo
capturado. Al cerrarlo se vuelve exactamente a donde se estaba. El apilado va por z-index explícito
(`porEncima`), no por el orden del DOM, que es demasiado frágil.

Por qué no se reusó el genérico: sus botones viven dentro de un `DialogDescription`, que es un `<p>`,
y meter botones ahí es HTML inválido. Además el flujo tiene tres salidas, no dos.

**Guarda añadida:** si el expediente se abrió encima de un alta en curso, «Editar» reemplazaría lo
que se está capturando. En ese caso se cierra el expediente y se avisa, en vez de perder el trabajo.

### 3. Al crear, el formulario se cierra y abre el expediente

Antes el formulario se quedaba abierto en modo «Cliente creado» para adjuntar evidencias. Ya no hace
falta: el expediente tiene su propia pestaña de Evidencias **y** además muestra todo lo capturado, así
que el flujo nuevo no pierde nada y sí gana la confirmación visual de que quedó bien.

El expediente abre con una **barra temporal** —solo esa primera vez— con los dos caminos que siguen
de verdad: «Registrar otro» y «Editar».

### Verificación

Trece aserciones en navegador real: sin escribir nada no hay sugerencias; con `juan.perez` salen
exactamente 3 y la primera es gmail; al escribir `@out` se filtra a una sola; al elegirla se llena el
campo y desaparecen; un dominio propio no recibe ninguna. El aviso de duplicado nombra al parecido,
lo deja abrir, y **el formulario conserva lo capturado** después de hacerlo. «Crear de todas formas»
cierra el formulario y entrega el id creado.

`tsc` limpio en contenedor y equipo, `build` ✓, `oxlint` 30 avisos, ninguno nuevo respecto al paso 32.

### Nota de método

El banco de pruebas no arrancaba y el diálogo nunca aparecía. No era el código: al stub le faltaban
tres exports que el formulario importa. Vale la pena recordarlo — cuando una pantalla no monta en el
banco, lo primero que hay que leer es el error de consola del módulo, no el componente.

---

## 9.33 · Auditoría de Inventario: por qué fallaba Consumibles y el mensaje que mentía (Paso 34)

Rodrigo reportó que Consumibles decía «No se pudo cargar el catálogo» y que tampoco se podía dar de
alta nada, y pidió auditar el módulo.

### Qué se descartó, y con qué

- **No es la consulta ni falta un índice.** Las cuatro consultas del servicio son de **un solo
  campo** (`orderBy("nombre")`, o un `where` de igualdad). Firestore indexa esas automáticamente; un
  índice compuesto solo hace falta al combinar campos. `firestore.indexes.json` no necesita nada.
- **No es la transacción ni las validaciones.** `crearArticulo` escribe `existencia: 0`, que es lo
  que exige `articuloValido()`; los campos opcionales se omiten y pasan `textoOpc`; y el
  `tx.update` de `registrarMovimiento` toca únicamente `existencia`, que es lo que la regla del
  técnico permite.

Queda **`permission-denied`**: las reglas están escritas pero no publicadas. Era lo anunciado en el
paso 32.

### El error de verdad: el mensaje mentía

Cuando la carga fallaba, la tabla pintaba el **estado vacío** — «Todavía no hay consumibles dados de
alta», con su botón «Dar de alta el primero». O sea que ante un problema de permisos la app afirmaba
que la lista estaba vacía **y ofrecía una acción que también iba a fallar**. Eso es lo que convirtió
un despliegue pendiente en una sesión de depuración, y es culpa del código, no de las reglas.

Se agregó `src/utils/erroresFirestore.ts`, que traduce el código del error a algo accionable, y la
tabla ahora tiene un **estado de error propio, distinto del estado vacío**. Con `permission-denied`
además explica que `articulos` y `movimientos_inventario` son colecciones nuevas, que Firestore niega
por omisión lo que no tiene regla, y que las reglas están en `firestore.rules` sin publicar. Los
mismos mensajes se usan al crear, al mover existencia y al dar de baja.

### «Capturar desde el equipo»

Las dos formas de llenar el alta de un GPS eran dos botones sueltos en la cabecera —«Leer etiqueta» y
«Escanear IMEI»— y no se entendía cuál usar. Ahora son una sección con nombre y cada opción dice qué
hace y qué necesita:

- **Foto de la etiqueta** — «Una foto y se llenan IMEI, marca, modelo y número de serie.»
- **Escanear solo el código** — «Apunta la cámara al código de barras o QR. Llena únicamente el IMEI.»
  Sin cámara disponible queda deshabilitada y lo explica en vez de desaparecer sin más.

### Verificación

Nueve aserciones en navegador real, con el stub simulando **exactamente** el error de Rodrigo
(`permission-denied`): la tabla dice que es un problema de permisos, nombra `firestore.rules`, y
**NO** dice que la lista esté vacía ni ofrece crear el primero. En el alta de GPS aparecen la sección
y las dos leyendas.

`tsc` limpio en contenedor y equipo, `build` ✓, `oxlint` 30 avisos, ninguno nuevo.

Nota de método: una aserción falló porque el `<legend>` lleva `uppercase` por CSS e `innerText`
devuelve el texto ya transformado. **Séptima vez que la falla es de la prueba.**

### Cómo publicar las reglas (pendiente de Rodrigo)

El proyecto es `kotan-seguridad` y `firebase.json` ya apunta a `firestore.rules`:

    npx firebase deploy --only firestore:rules

O desde la consola de Firebase: proyecto **kotan-seguridad** → Firestore Database → pestaña **Reglas**
→ pegar el contenido de `firestore.rules` → **Publicar**. Ojo: el enlace directo a
`/firestore/databases/-default-/rules` rebota; hay que llegar navegando.

### Cierre del paso 34: reglas publicadas — y la trampa de los dos proyectos

Consumibles quedó funcionando. Pero el camino dejó una lección que vale más que el arreglo:

**Hay DOS proyectos de Firebase en la misma cuenta de Google.** KOTAN Fleet vive en
`kotan-seguridad`; el otro es una app de padrón (`simpatizantes`, `catalogo_apoyos`,
`entregas_apoyos`, `catalogo_gremios`, `usuarios_acceso`, `auditoria_logs`, `telemetria_lecturas`).
La consola abre el último proyecto visitado, así que es facilísimo publicar en el equivocado — y eso
fue justo lo que pasó: las reglas de KOTAN se publicaron sobre el padrón y esa app quedó **caída**
hasta restaurarlas. Falló cerrada, o sea que no se expuso ningún dato de los ciudadanos; solo dejó de
funcionar.

**La comprobación que zanja la duda en cinco segundos**, y que hay que hacer ANTES de tocar reglas:

    grep VITE_FIREBASE_PROJECT_ID .env      →  kotan-seguridad

Y en la consola, la pestaña **Datos** del proyecto debe mostrar `clientes`, `vehiculos`,
`dispositivos_gps`, `pagos`, `mantenimientos`, `usuarios`. Si aparecen `simpatizantes` o
`catalogo_apoyos`, es el otro proyecto y no hay que publicar nada ahí.

Queda anotado para quien siga: **antes de publicar reglas, verificar el proyecto contra el `.env`,
no contra lo que la consola tenga abierto.**
