# Fusions3D Gateway

API Gateway de Fusions3D. Recibe todas las peticiones del frontend en el puerto `4000` y las reenvía al servicio que corresponde según el prefijo de la ruta. Solo enruta: no valida tokens ni transforma peticiones o respuestas.

## Rutas

| Prefijo | Destino | Variable |
|---|---|---|
| `/api/*` | Backend (`fusions3d-back`, puerto 3000) | `BACK_URL` |
| `/health` | Health check propio del gateway | — |

El microservicio de IA (`fusions3d-ai`) no pasa por el gateway: lo llama solo el backend.

Las rutas no reconocidas responden `404` con `ROUTE_NOT_FOUND`. Si un servicio no responde, el gateway responde `502` con `SERVICE_UNAVAILABLE`. El endpoint público de Stripe `/api/payments/webhook` se reenvía al backend sin transformarlo: conserva el body, `Content-Type`, `Stripe-Signature` y el resto necesario para verificar la firma.

## Configuración

Copia `.env.example` a `.env`:

```env
PORT=4000
BACK_URL=http://localhost:3000
CORS_ORIGIN=http://localhost:4200
TRUST_PROXY=
```

Para añadir un servicio, agrega una entrada en `src/config/routes.js`:

```js
{ prefix: '/otro', target: process.env.OTRO_URL || 'http://localhost:3005' }
```

## Puesta en marcha

```bash
cd fusions3d-gateway
npm install
npm run dev
```

Orden de arranque: backend (`fusions3d-back`, puerto 3000) y después el gateway (puerto 4000). El frontend llama a `http://localhost:4000/api`.

## Notas

- Las cookies de sesión (`fusions3d_access`, `fusions3d_refresh`) se reenvían sin cambios porque el gateway no altera los paths.
- El gateway añade las cabeceras `X-Forwarded-For`, `X-Forwarded-Host` y `X-Forwarded-Proto`. Si hay un proxy delante, define `TRUST_PROXY`.
- El backend usa la IP del cliente para los límites de peticiones y para la auditoría del panel. Para que vea la IP real y no la del gateway, define también `TRUST_PROXY` en `fusions3d-back` (p. ej. `1`, el gateway es un salto).
- Las rutas nuevas del panel (`/api/coupons`, `/api/audit-logs`, `/api/admin/stats` y las descargas `invoice.pdf`) entran por el mismo prefijo `/api/*`: no hace falta configurarlas. Los PDF se reenvían tal cual, con su `Content-Type` y `Content-Disposition`.
- CORS se gestiona en el gateway con `CORS_ORIGIN` y credenciales.
- Para Stripe, no pongas `/api/payments/webhook` detrás de autenticación JWT; la firma del webhook la valida el backend con `STRIPE_WEBHOOK_SECRET`. En Stripe usa como endpoint la URL pública del gateway: `https://<dominio>/api/payments/webhook`.
- El gateway no recibe ni muestra datos de tarjeta: Stripe Elements se comunica con Stripe y solo envía el resultado mediante el PaymentIntent.
