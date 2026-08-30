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
- **Respaldo con cámara móvil:** pendiente — se sugiere `html5-qrcode` (ya instalado) para técnicos
  en campo que usen la cámara de su celular.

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
| 4 | Módulo de dispositivos GPS y escáner (hook + recepción masiva de inventario) | ✅ Hecho el flujo completo de alta por escáner; falta el resto del CRUD de inventario (edición, baja, reparación) |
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

### 9.1 Mapa de flota: solo direcciones, no rastreo en tiempo real

El mapa en `/mapa` ubica a los clientes (con vehículos asignados) usando su **dirección
registrada**, geocodificada con la Google Geocoding API (`VITE_GOOGLE_MAPS_API_KEY`, ya
provisionada). Esto NO es la posición real de los dispositivos GPS — es un punto de partida útil
mientras KOTAN no tenga conectada una fuente de posición en vivo de los rastreadores (Coban,
Teltonika, Sinotrack, Concox). Cuando definan esa fuente (típicamente la plataforma/API propia
del fabricante), se puede alimentar el mismo mapa con la posición real en vez de (o junto a) los
pines por dirección — decisión ya conversada con el usuario el 2026-08-25.

### 9.2 Pendiente: Storage requiere plan Blaze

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
- **Pendiente / gap conocido:** `traspasarGpsAVehiculo` (mover un GPS directo de un vehículo a
  otro, sin pasar por stock) sigue sin un botón/flujo en la UI — hoy el único camino para mover un
  GPS de un vehículo a otro es desmontarlo (a stock) y luego instalarlo en el otro vehículo vía un
  segundo ticket. Si KOTAN necesita el traspaso directo como flujo frecuente, es la siguiente
  mejora natural de este módulo.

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
- El expediente (`ClientDetailDialog.tsx`) tiene dos botones "Editar cliente" visibles al mismo
  tiempo (uno en la barra de acciones de arriba, otro en el pie) — se dejaron ambos por ahora para
  no quitar una función existente sin que el usuario lo pida explícitamente, pero es una redundancia
  visual que se podría simplificar a uno solo en una futura pasada si el usuario está de acuerdo.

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
