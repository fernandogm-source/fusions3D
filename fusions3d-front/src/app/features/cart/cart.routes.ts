import { Routes } from '@angular/router';

/** Rutas del carrito. Se montan bajo `ShopLayout` con `authGuard` en `app.routes.ts`. */
export const CART_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/cart/cart').then((m) => m.CartPage),
    title: 'Carrito | Fusions3D',
  },
  {
    path: 'resumen',
    loadComponent: () => import('./pages/cart-summary/cart-summary').then((m) => m.CartSummaryPage),
    title: 'Resumen del pedido | Fusions3D',
  },
];
