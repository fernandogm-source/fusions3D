import { Routes } from '@angular/router';

export const PROFILE_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/profile/profile').then((m) => m.ProfilePage),
    title: 'Mi perfil | Fusions3D',
  },
  {
    path: 'likes',
    loadComponent: () => import('./pages/profile-likes/profile-likes').then((m) => m.ProfileLikesPage),
    title: 'Mis likes | Fusions3D',
  },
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
