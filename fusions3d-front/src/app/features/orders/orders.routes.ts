import { Routes } from '@angular/router';

export const ORDERS_ROUTES: Routes = [
  { path: '', loadComponent: () => import('./pages/orders-users/orders-users').then((m) => m.OrdersUsersPage), title: 'Pedidos | Fusions3D' },
  { path: 'users/:userId', loadComponent: () => import('./pages/orders-user/orders-user').then((m) => m.OrdersUserPage), title: 'Pedidos del usuario | Fusions3D' },
  {
    path: 'users/:userId/orders/:id',
    loadComponent: () => import('../profile/pages/profile-invoice-detail/profile-invoice-detail').then((m) => m.ProfileInvoiceDetailPage),
    data: { admin: true },
    title: 'Pedido | Fusions3D',
  },
];
