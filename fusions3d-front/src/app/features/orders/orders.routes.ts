import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';

export const ORDERS_ROUTES: Routes = [
  { path: '', loadComponent: () => import('./pages/orders-list/orders-list').then((m) => m.OrdersListPage), title: 'Pedidos | Fusions3D' },
  { path: ':id', loadComponent: () => import('./pages/order-detail/order-detail').then((m) => m.OrderDetailPage), title: 'Pedido | Fusions3D' },
  // Rutas antiguas (pedidos por usuario): ahora son un filtro del listado global.
  {
    path: 'users/:userId',
    redirectTo: ({ params }) => inject(Router).createUrlTree(['/admin/orders'], { queryParams: { userId: params['userId'] } }),
  },
  { path: 'users/:userId/orders/:id', redirectTo: '/admin/orders/:id' },
];
