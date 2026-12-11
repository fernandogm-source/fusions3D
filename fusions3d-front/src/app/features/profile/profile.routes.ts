import { Routes } from '@angular/router';

const PROFILE_ROUTE: Routes[number] = {
  path: '',
  loadComponent: () => import('./pages/profile/profile').then((m) => m.ProfilePage),
  title: 'Mi perfil | Fusions3D',
};

const LIKES_ROUTE: Routes[number] = {
  path: 'likes',
  loadComponent: () => import('./pages/profile-likes/profile-likes').then((m) => m.ProfileLikesPage),
  title: 'Mis likes | Fusions3D',
};

/** Perfil del cliente: incluye sus facturas. */
export const PROFILE_ROUTES: Routes = [
  PROFILE_ROUTE,
  LIKES_ROUTE,
  {
    path: 'facturas',
    loadComponent: () => import('./pages/profile-invoices/profile-invoices').then((m) => m.ProfileInvoicesPage),
    title: 'Mis facturas | Fusions3D',
  },
  {
    path: 'facturas/:id',
    loadComponent: () => import('./pages/profile-invoice-detail/profile-invoice-detail').then((m) => m.ProfileInvoiceDetailPage),
    title: 'Factura | Fusions3D',
  },
];

/** Perfil del admin: no compra, así que no tiene facturas propias (los pedidos se ven en el panel). */
export const ADMIN_PROFILE_ROUTES: Routes = [PROFILE_ROUTE, LIKES_ROUTE];
