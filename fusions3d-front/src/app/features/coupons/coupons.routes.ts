import { Routes } from '@angular/router';

export const COUPONS_ROUTES: Routes = [
  { path: '', loadComponent: () => import('./pages/coupons-list/coupons-list').then((m) => m.CouponsListPage), title: 'Cupones | Fusions3D' },
  { path: 'nuevo', loadComponent: () => import('./pages/coupon-edit/coupon-edit').then((m) => m.CouponEditPage), title: 'Nuevo cupón | Fusions3D' },
  { path: ':id/editar', loadComponent: () => import('./pages/coupon-edit/coupon-edit').then((m) => m.CouponEditPage), title: 'Editar cupón | Fusions3D' },
];
