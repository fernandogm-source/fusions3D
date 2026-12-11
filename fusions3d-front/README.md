# Fusions3D — Frontend

Aplicación SPA de la tienda pública y del panel de administración de Fusions3D, desarrollada con Angular 20 y TypeScript. Consume la API REST de `fusions3d-back`.

El diseño usa un tema oscuro con acento naranja, Tailwind CSS 4, Inter y Space Grotesk. La tienda usa una cabecera compartida; el panel usa una sidebar en escritorio.

Dependencias destacadas: `@stripe/stripe-js` (pago con tarjeta), `ng-apexcharts` + `apexcharts` (gráficas del inicio del panel, cargadas solo en esa página), `@angular/cdk` (arrastrar y soltar imágenes) y SweetAlert2 (avisos y confirmaciones).

## Requisitos e instalación

- Node.js >= 20
- La API, el gateway y MongoDB en ejecución. En desarrollo el frontend llama al gateway (`http://localhost:4000/api`), que reenvía al backend (`http://localhost:3000`).

```bash
cd fusions3d-front
npm install
npm start
```

Abre `http://localhost:4200`.

## Comandos

| Comando | Acción |
|---|---|
| `npm start` | Angular dev server |
| `npm run build` | Build en `dist/` |
| `npm run watch` | Build de desarrollo en modo watch |
| `npm test -- --watch=false --browsers=ChromeHeadless` | Tests unitarios en Chrome Headless |

## Configuración de API

La URL base se configura en `src/environments/`:

| Archivo | Uso | Valor actual |
|---|---|---|
| `environment.development.ts` | Desarrollo | `http://localhost:4000/api` |
| `environment.ts` | Build de producción | `http://localhost:4000/api` (placeholder local) |

**Antes de desplegar**, cambia `apiUrl` en `environment.ts` por la URL pública HTTPS del gateway. El backend también debe permitir el origen del frontend mediante `CORS_ORIGIN`. El gateway reenvía `/api/*` al backend y conserva la firma del webhook. La clave publicable de Stripe debe pertenecer al mismo modo (`test`/`live`) que `STRIPE_SECRET_KEY` del backend.

`stripePublishableKey` (en ambos archivos de entorno) debe contener la clave publicable de Stripe: `pk_test_…` en desarrollo. Sin ella, el modal de pago no puede cobrar.

## Sesión

La sesión la gestiona la API con dos cookies `HttpOnly` que el frontend nunca lee: un access token (1 hora) y un refresh token (7 días). Las peticiones se envían con `withCredentials`, y `authInterceptor` trata los 401 según el código de error:

| Código | Acción del frontend |
|---|---|
| `ACCESS_TOKEN_EXPIRED` | Llama a `POST /auth/refresh` y reintenta la petición original. Si varias peticiones fallan a la vez, comparten una sola renovación. |
| `SESSION_EXPIRED` | Llama a `POST /auth/logout`, vacía el estado y lleva a `/login?reason=expired` con el aviso de sesión expirada. |
| `AUTHENTICATION_REQUIRED` | Visitante sin sesión: solo vacía el estado local. Si la sesión se pierde mientras se usa, se trata como `SESSION_EXPIRED`. |

Las rutas `/auth/login`, `/auth/register`, `/auth/refresh` y `/auth/logout` no entran en esta lógica, para evitar bucles. `/auth/me` sí puede renovar la sesión, porque se llama al arrancar la aplicación.

Los likes de variantes necesitan sesión: si el visitante pulsa "me gusta" en la tienda, se le lleva al login conservando la página actual. `VariantLikesService` consulta el estado (`likes/me`), da y quita el like, y devuelve `{ liked, likesCount }`. El componente `shop/components/variant-like/` muestra el botón y el contador en el detalle de impresión (`/shop/:slug`). La página `/perfil/likes` (`features/profile/pages/profile-likes/`) lista las variantes marcadas, paginadas, con `ProfileLikesStore`.

El carrito y el checkout (`features/cart/`) necesitan sesión:

- `CartStore` (`core/store/cart.store.ts`) guarda la última respuesta del backend; no calcula precios ni totales. Cada acción genera una `Idempotency-Key` que se reutiliza en sus reintentos, envía el `version` conocido como `If-Match` y se ejecuta en serie para que las respuestas lleguen en orden. Ante fallos de red, timeout o 5xx reintenta hasta 3 veces; ante un 4xx no reintenta. Tras un fallo vuelve a pedir el carrito real.
- Si el visitante intenta añadir algo sin sesión, se le ofrece iniciarla y se le devuelve a la página de origen.
- `CartService` encapsula las llamadas a `/cart`.
- **Dirección de envío obligatoria**: el resumen del carrito lista las direcciones del perfil (marcada la predeterminada) para elegir una. Sin direcciones, "Finalizar compra" queda deshabilitado y se enlaza al perfil para añadirla.
- **Cupón de descuento (uno por pedido)**: el campo "Código de descuento" pide una vista previa (`/checkout/coupon/preview`) y muestra subtotal, descuento y total. Si el cupón no vale, el motivo aparece junto al campo (sin aviso emergente). Si el carrito cambia, el descuento se recalcula o se quita con un aviso si deja de valer.
- En `/carrito`, "Finalizar compra" llama a `CheckoutService.checkout()` con la dirección elegida y el cupón aplicado, y con una `Idempotency-Key` que se genera en el primer intento y se reutiliza en los reintentos hasta que el checkout termina con éxito. Así, un reintento tras un fallo de red no puede crear un segundo pedido. Si cambian el cupón o la dirección, la petición es otra y se usa una clave nueva. El backend crea el pedido pendiente y vacía el carrito. Al terminar, recarga el carrito y navega a `/perfil/facturas/:id?pagar=1`. Mientras la petición está en curso, el botón se deshabilita. Si falla (por ejemplo, con un pedido pendiente ya existente), muestra el error debajo del botón.
- `CheckoutService` (`core/services/checkout.service.ts`) llama a `/checkout`, `/checkout/coupon/preview`, `/checkout/orders`, `/checkout/orders/:id`, `/checkout/orders/:id/cancel` (botón "Cancelar pedido" en el detalle de una factura pendiente) y `/checkout/orders/:id/invoice.pdf`.
- El ADMIN no tiene carrito ni facturas propias: no ve el icono del carrito ni el botón "Añadir al carrito", la ruta `/carrito` no existe para él (`nonAdminMatch`) y su perfil usa `ADMIN_PROFILE_ROUTES` (sin `facturas`).
- Las facturas las muestran `features/profile/pages/profile-invoices/` (listado paginado con `?page=`) y `features/profile/pages/profile-invoice-detail/` (detalle del pedido). El detalle incluye la dirección de envío, el estado del envío con su número de seguimiento, el historial del pedido, el descuento del cupón y, si está pagado, el número de factura y el botón **"Descargar factura (PDF)"**. Las imágenes de las líneas usan la portada de la impresión y, si no tiene, un placeholder.
- Las descargas de PDF se piden con `HttpClient` y `responseType: 'blob'` (así el interceptor añade la sesión) y se guardan con `shared/utils/download.util.ts`. Si la API responde con error, el Blob se convierte al JSON de la API para mostrar su mensaje.
- Pago de pedidos pendientes: solo las cuentas con rol `USER` pueden ver el botón "Pagar" y abrir el `<dialog>` con los campos de tarjeta de Stripe Elements (número, caducidad y CVC, sin código postal). El ADMIN no usa esta pantalla: gestiona los pedidos desde su propio detalle del panel (`/admin/orders/:id`). Con `?pagar=1`, el modal se abre automáticamente al cargar solo si la cuenta puede pagar. El flujo es `PaymentService.createIntent()` → `stripe.confirmCardPayment(clientSecret)` → `PaymentService.confirm()`. El estado lo decide el backend y el webhook firmado `payment_intent.succeeded` puede completar el pedido aunque el navegador se cierre después de cobrar. Al confirmarse, el carrito se refresca (`CartStore.load()`), el modal se cierra y aparece el aviso `showSuccessDialog()`. Una única instancia de Stripe (`loadStripe`) se comparte entre los campos y la confirmación.
- `PaymentService` (`core/services/payment.service.ts`) llama a `/payments/:id/intent` y `/payments/:id/confirm`.

Las valoraciones de la tienda se muestran en el detalle de impresión (`/shop/:slug`):

- Cada variante muestra su media de estrellas y el número de valoraciones (`app-star-rating`). Si no tiene ninguna, aparece "Sin valoraciones".
- El bloque "Valoraciones" (`shop/components/print-reviews/`) incluye el resumen de la opinión generado con IA, el reparto de estrellas con filtros por valoración y la lista de comentarios, con su variante y material.
- Cualquier visitante puede leer los comentarios. Para escribir, editar o borrar hace falta sesión: un usuario puede dejar un solo comentario por variante, editar el suyo y borrarlo. Los ADMIN pueden borrar cualquier comentario.
- `ShopReviewsStore` (`shop/store/shop-reviews.store.ts`) gestiona la lista, los filtros, el formulario del modal y las acciones. `PrintReviewsService` y `AdminReviewsService` encapsulan las llamadas HTTP.
- Los errores de los comentarios se muestran dentro del modal, así que `errorInterceptor` no añade el aviso emergente en esas rutas.

En el panel, la sección "Comentarios" (solo ADMIN) muestra primero las impresiones con comentarios, con su número y media, con buscador por nombre, orden (nombre, media o número de comentarios, de mayor a menor o de menor a mayor) y paginación. Desde ahí se abre el listado de una impresión con su análisis de sentimiento (porcentajes de positivos, neutros y negativos y un resumen generado con IA) y los comentarios, filtrables por estrellas, con la opción de borrarlos.

El registro (`/register`) valida email, nombre de usuario (3 a 30 caracteres) y contraseña de al menos 12 caracteres, con confirmación. Al crear la cuenta lleva a `/login?registered=1`; no inicia sesión automáticamente.

## Organización

La aplicación usa componentes standalone, rutas lazy-loaded, Reactive Forms, RxJS y Signals.

```text
src/app/
├── core/
│   ├── guards/        # authGuard, adminGuard y adminMatch/nonAdminMatch (canMatch)
│   ├── interceptors/  # Sesión (renovación y 401), loading y errores HTTP
│   ├── models/        # Modelos tipados por recurso
│   ├── services/      # Servicios HTTP tipados por recurso + ApiService
│   └── store/         # Stores Signals: auth, profile, caché/selección y CRUD
├── features/
│   ├── auth/          # Login (/login) y registro de clientes (/register)
│   ├── shop/          # Tienda pública: inicio, catálogo, detalle y valoraciones
│   ├── cart/          # Carrito y finalización de la compra (checkout)
│   ├── profile/       # Perfil, Mis likes y Mis facturas
│   ├── dashboard/     # Inicio del panel (/inicio): métricas y gráficas
│   ├── impresions/    # Impresiones (nombre histórico de la carpeta)
│   ├── categories/
│   ├── materials/
│   ├── print-variants/
│   ├── orders/        # Pedidos del panel: listado global y detalle con gestión del envío
│   ├── coupons/       # Cupones de descuento
│   ├── audit/         # Registro de auditoría
│   ├── reviews/       # Comentarios del panel (moderación y sentimiento)
│   ├── roles/
│   └── users/         # Usuarios y ficha de usuario
├── layouts/
│   ├── shop-layout/   # Layout público: cabecera compartida, outlet y pie
│   └── main-layout/   # Layout del panel: sidebar, cabecera compartida, outlet y loader
└── shared/            # Componentes (store-header, admin-list, sort-header, bulk-action-bar…), validadores y utilidades
```

Cada feature de negocio tiene sus propias rutas, páginas y componentes específicos:

```text
features/<recurso>/
├── <recurso>.routes.ts
├── components/
│   ├── <recurso>-form/
│   └── <recurso>-table/
└── pages/
    ├── <recurso>-list/
    ├── <recurso>-create/
    └── <recurso>-edit/
```

La feature de impresiones también incluye una página de detalle en el panel (`/impresiones/:slug`). La tienda pública tiene su propio detalle (`/shop/:slug`).

### Cabecera compartida

`shared/components/store-header/` (`app-store-header`) es la cabecera que comparten la tienda y el panel. Contiene:

- Logo, buscador (escritorio y móvil) y navegación "Inicio" / "Catálogo".
- Enlace "Panel" (solo para ADMIN).
- Sin sesión: botón "Entrar" que lleva a `/login` conservando la página actual en `returnUrl`.
- Con sesión: avatar y nombre del usuario (enlace a `/perfil`) y botón de cerrar sesión.

En el panel, la cabecera sustituye a la antigua topbar. En móvil no hay botón de menú, así que el sidebar solo se muestra en escritorio. El componente `layouts/main-layout/topbar/` ya no se usa.

## Rutas de la aplicación

### Públicas (layout de tienda)

| Página | Ruta |
|---|---|
| Inicio de la tienda | `/` |
| Catálogo | `/shop` |
| Detalle de impresión | `/shop/:slug` |
| Login | `/login` |

### Sesión iniciada (cliente)

| Página | Ruta | Notas |
|---|---|---|
| Perfil | `/perfil` | Dentro del layout de tienda, con la cabecera compartida |
| Mis likes | `/perfil/likes` | Variantes marcadas con me gusta, paginadas |
| Mis facturas | `/perfil/facturas` | Pedidos del usuario con su código y total, paginados |
| Detalle de factura | `/perfil/facturas/:id` | Líneas, descuento, total, pago, envío con seguimiento e historial. Los pedidos pendientes se pagan desde aquí (`?pagar=1` abre el modal al cargar); los pagados permiten descargar la factura en PDF |
| Carrito | `/carrito` | Líneas con portada y cantidades, dirección de envío, cupón de descuento y total, con el botón "Finalizar compra" que crea el pedido y abre su pago. Requiere sesión |

### Panel de administración (solo ADMIN)

| Feature | Listado / papelera | Crear | Detalle | Editar |
|---|---|---|---|---|
| Inicio | `/inicio` | — | — | — |
| Perfil | `/perfil` | — | — | — |
| Impresiones | `/impresiones` | `/impresiones/nueva` | `/impresiones/:slug` | `/impresiones/:id/editar` |
| Categorías | `/admin/categories` | `/admin/categories/nueva` | — | `/admin/categories/:id/editar` |
| Materiales | `/admin/materials` | `/admin/materials/nuevo` | — | `/admin/materials/:id/editar` |
| Variantes | `/admin/print-variants` | `/admin/print-variants/nueva` | — | `/admin/print-variants/:id/editar` |
| Roles | `/admin/roles` | `/admin/roles/nuevo` | — | `/admin/roles/:id/editar` |
| Usuarios | `/admin/users` | `/admin/users/nuevo` | `/admin/users/:id` (ficha) | `/admin/users/:id/editar` |
| Comentarios | `/admin/reviews` (impresiones con comentarios) | — | `/admin/reviews/:printId` (comentarios y sentimiento) | — |
| Pedidos | `/admin/orders` (todos los clientes; `?userId=` filtra por uno) | — | `/admin/orders/:id` (gestión del pedido) | — |
| Cupones | `/admin/coupons` | `/admin/coupons/nuevo` | — | `/admin/coupons/:id/editar` |
| Auditoría | `/admin/audit` | — | Diálogo con los cambios de cada registro | — |

Las rutas antiguas `/admin/orders/users/:userId` y `/admin/orders/users/:userId/orders/:id` redirigen al listado filtrado por usuario y al detalle nuevo.

La sidebar agrupa el panel en **General** (Inicio), **Catálogo** (Impresiones), **Ventas** (Pedidos, Cupones y Comentarios) y **Administración** (Categorías, Materiales, Variantes, Roles, Usuarios y Auditoría).

#### Inicio (`/inicio`)

Usa una sola petición, `GET /admin/stats?range=`, con selector de periodo (7 días, 30 días, 90 días o 12 meses; se recuerda en `localStorage`):

- Tarjetas de ingresos, pedidos pagados, ticket medio, clientes nuevos, margen estimado, descuentos y pedidos creados, con la variación frente al periodo anterior (`app-kpi-card`).
- Acceso directo a los pedidos **pendientes de preparar o enviar**.
- Gráfica de ventas por día o por mes (ingresos y pedidos pagados) y donut del estado de los pedidos, con `ng-apexcharts`.
- Más vendidos, ventas por categoría, pedidos más antiguos por preparar, últimas valoraciones, cupones más usados y totales del catálogo.

#### Pedidos

- **Listado global** (`features/orders/pages/orders-list/`): todos los pedidos con su cliente, estado de pago y de envío. Filtros por búsqueda (código, email o usuario), pago, envío, fechas e importe; orden por fecha, código o importe; botón "Pendientes de preparar". Todo se guarda en la URL.
- **Detalle** (`features/orders/pages/order-detail/`): líneas, cliente y dirección, progreso del envío, historial, totales con descuento y número de factura. Desde aquí se avanza el envío paso a paso (imprimiendo → enviado con número de seguimiento y transportista → entregado), se cancela un pedido pendiente de pago, se guardan notas internas y se descarga la factura en PDF.

#### Cupones

Listado con estado (vigente, programado, caducado, agotado, desactivado), usos, descuento concedido y acciones en bloque. El formulario (`coupon-edit`, el mismo para crear y editar) recoge tipo y valor, tope, pedido mínimo, usos totales y por cliente, vigencia y estado, y muestra un ejemplo del descuento sobre un carrito de 50 €.

#### Ficha de usuario (`/admin/users/:id`)

Pestañas **Resumen** (contacto, direcciones, compras y cupones usados), **Pedidos** (últimos pedidos y enlace a todos), **Comentarios**, **Sesiones** (sesiones abiertas y botón "Cerrar todas las sesiones", con efecto inmediato) y **Actividad** (cambios de la auditoría sobre esa cuenta).

#### Auditoría (`/admin/audit`)

Tabla de cambios hechos desde el panel (fecha, admin, acción, elemento con enlace), con filtros por texto, tipo de elemento, acción y fechas guardados en la URL. "Ver cambios" abre un diálogo con IP, navegador y la tabla campo · antes → después (`audit-changes`).

El perfil de un admin se muestra dentro del panel (con sidebar). El de un cliente se muestra dentro del layout de tienda.

#### Listados del panel

Impresiones, variantes, categorías, materiales, roles, usuarios y cupones extienden la clase base `AdminPagedList<T>` (`shared/components/admin-list/admin-paged-list.ts`). Cada listado solo indica cómo pedir una página, cómo ejecutar una acción en bloque, el orden por defecto y sus filtros; la base se encarga de lo demás:

- **Estado en la URL**: búsqueda (`search`), página (`page`), papelera (`trash`), orden (`sort` y `dir`) y filtros propios (`categoryId`, `status`, `isActive`, `roleId`, `materialId`, `minPrice`, `maxPrice`…) están en los query params. Recargar o volver atrás conserva el estado. Los valores por defecto no se escriben en la URL.
- **Paginación en el servidor** con `GET /<recurso>/page`. Todos los listados usan `app-pagination` de 10 en 10. Si una página queda vacía tras borrar, la URL pasa a la última página disponible.
- **Orden por columnas**: `th[appSortHeader]` (`shared/components/sort-header/`) muestra la flecha de la columna activa y alterna ascendente/descendente; el estado se anuncia con `aria-sort`.
- **Búsqueda sin parpadeos**: `app-search-input` espera tras la última tecla. Cada cambio cancela la petición anterior (`switchMap`) y los resultados previos se mantienen hasta que llegan los nuevos.
- **Selección y acciones en bloque**: las tablas extienden `AdminTableBase<T>` (casilla por fila y casilla de "todas" de la página, con estado indeterminado). Al seleccionar aparece `app-bulk-action-bar` (Activar, Desactivar, Eliminar o, en la papelera, Restaurar). Desactivar y eliminar piden confirmación. El resultado se muestra con `showBulkResult()`: un aviso si todo ha ido bien o un diálogo con cada elemento que no se ha podido cambiar y su motivo. La selección se vacía al cambiar de página o de filtros. En usuarios no se puede seleccionar la cuenta propia.
- **Peticiones silenciosas**: las búsquedas, paginaciones y filtros se piden con `ApiService.get(..., { silent: true })`, que no activa el loader global (`SKIP_GLOBAL_LOADER`). El loader solo aparece en las acciones que lo necesitan (cargar un detalle, guardar, borrar).
- Helpers compartidos: `shared/utils/admin-list-query.util.ts` (leer y escribir el estado de la URL) y `core/models/page.model.ts` (`Page<T>`, `AdminPageQuery`, `toPageParams()`, `BulkAction`, `BulkResult` y `ADMIN_PAGE_LIMIT`).

Pedidos, auditoría y comentarios tienen listados propios con el mismo comportamiento de URL, búsqueda y paginación, sin acciones en bloque.

La papelera se abre desde el listado de cada feature y no tiene una ruta independiente. Las features se cargan bajo demanda con `loadChildren`.

## Autenticación y navegación

- El login (`/login`) envía las credenciales a la API. La API devuelve la sesión en una cookie `HttpOnly`; el frontend no guarda tokens en el navegador.
- `AuthStore` mantiene el usuario actual. `restoreSession()` consulta `/api/auth/me` una sola vez por carga y se llama desde las guardas y desde la cabecera.
- Tras iniciar sesión, el usuario vuelve a `returnUrl` si existe; si no, va a `/` (admins y clientes).
- `authGuard` exige sesión y redirige a `/login` con `returnUrl`. `adminGuard` exige rol ADMIN; un cliente que intente entrar en el panel se redirige a `/perfil`.
- `adminMatch` y `nonAdminMatch` eligen la variante de `/perfil` según el rol: el admin la ve dentro del panel y el cliente dentro de la tienda.
- El interceptor de autenticación envía las cookies con cada petición y redirige a `/login` cuando la API responde `401`.

## API consumida

Base URL: `${environment.apiUrl}`. Recursos:

| Feature | Endpoint |
|---|---|
| Autenticación | `/auth` (`login`, `me`, `logout`) |
| Perfil | `/profiles` |
| Tienda pública | `/shop` |
| Likes de variantes | `/shop/variants/:slug/likes` (`VariantLikesService`) |
| Mis likes | `/profiles/likes` (`ProfileLikesService`) |
| Carrito | `/cart` (`CartService`, `CartStore`) |
| Checkout y facturas | `/checkout`, `/checkout/orders`, `/checkout/orders/:id`, `/checkout/orders/:id/cancel` (`CheckoutService`) |
| Pagos de pedidos (solo USER) | `/payments/:id/intent`, `/payments/:id/confirm` (`PaymentService`) |
| Valoraciones de la tienda | `/shop/prints/:slug/reviews`, `/reviews/summary`, `/reviews/ai-summary`, `/reviews/me` (`PrintReviewsService`) |
| Comentarios (panel) | `/reviews`, `/reviews/prints`, `/reviews/prints/:printId/sentiment` (`AdminReviewsService`) |
| Inicio del panel | `/admin/stats` (`AdminStatsService`) |
| Pedidos (panel) | `/orders`, `/orders/:id`, `/orders/:id/fulfillment`, `/orders/:id/cancel`, `/orders/:id/notes`, `/orders/:id/invoice.pdf` (`AdminOrdersService`) |
| Cupones | `/coupons` (`CouponsService`) |
| Auditoría | `/audit-logs` (`AuditLogsService`) |
| Impresiones | `/prints` (`/page`, `/bulk`) |
| Categorías | `/categories` (`/page`, `/bulk`) |
| Materiales | `/materials` (`/page`, `/bulk`) |
| Variantes | `/print-variants` (`/page`, `/bulk`) |
| Roles | `/roles` (`/page`, `/bulk`) |
| Usuarios | `/users` (`/page`, `/bulk`, `/:id/overview`, `/:id/revoke-sessions`) |

Los recursos usan la envolvente `{ success, data }`; `ApiService` desenvuelve `data` y aplica timeout. Los errores se traducen en `error-message.util.ts` y se notifican mediante el interceptor/SweetAlert2. El interceptor no muestra el aviso en las descargas de PDF ni en la vista previa de cupones, porque esas pantallas muestran el error en su sitio.

Las impresiones y categorías pueden incluir imágenes pobladas; las variantes no tienen imágenes. En el formulario de impresión cada imagen tiene URL, **texto alternativo** y **portada** (solo una), con vista previa. El orden se cambia **arrastrando** (Angular CDK `cdkDropList`) o con los botones ↑/↓, accesibles con teclado; si se quita la portada, pasa a serlo la primera. Se envían como `{ imageUrl, altText, isCover }` en orden; al actualizar, la lista reemplaza las imágenes asociadas (una lista vacía las elimina). No hay subida de archivos ni endpoints independientes para imágenes. Las imágenes se conservan y se muestran aunque la impresión o categoría esté inactiva o en la papelera; se usa un placeholder cuando no hay ninguna imagen asociada.

## Estado y formularios

- Los stores usan Signals para lista, selección, caché, carga, error y operaciones CRUD. `DependencyRefreshStore` notifica cambios en categorías, impresiones, materiales y roles; el store de variantes actualiza sus listados relacionados sin recargar la página.
- Los formularios son componentes propios de cada feature y reciben el registro inicial en modo edición. Las variantes no tienen nombre personalizado: se identifican por SKU y muestran impresión, material y color.
- La lista y la papelera se mantienen como vistas separadas. Los listados del panel ya no cargan todo en los stores: piden cada página al servidor. Los stores siguen sirviendo a los formularios, a los selectores y a la edición.
- `ApiService` centraliza las peticiones y la envoltura de respuesta; los interceptores gestionan sesión, carga y errores.
- Los listados de impresiones y variantes muestran avisos `dependencyIssues` cuando una referencia está ausente, eliminada o inactiva. La API devuelve `409 DEPENDENCY_UNAVAILABLE` si una operación requiere una dependencia que no está disponible y `409 DEPENDENTS_EXIST` si se intenta desactivar o borrar lógicamente un recurso con dependientes. Los errores de acciones se notifican mediante el interceptor sin sustituir la vista ya cargada; los fallos al cargar muestran el estado de error. En ciertos conflictos de dependencias durante la edición, la interfaz vuelve al listado.

## Seguridad

Las guardas del frontend solo mejoran la navegación: ocultar enlaces o bloquear rutas no protege los datos. La protección real está en la API, que exige una sesión válida y, para las rutas de administración, rol `ADMIN`.

> [← Volver al README principal](../README.md)
