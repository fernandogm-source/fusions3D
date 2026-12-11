import { Routes } from '@angular/router';
import { adminGuard } from './core/guards/admin.guard';
import { authGuard } from './core/guards/auth.guard';
import { adminMatch, nonAdminMatch } from './core/guards/role-match.guard';
import { SHOP_ROUTES } from './features/shop/shop.routes';

export const routes: Routes = [
  {
    path: 'login',
    loadChildren: () => import('./features/auth/auth.routes').then((m) => m.AUTH_ROUTES),
  },
  {
    path: 'register',
    loadChildren: () => import('./features/auth/auth.routes').then((m) => m.REGISTER_ROUTES),
  },
  {
    path: '',
    loadComponent: () => import('./layouts/shop-layout/shop-layout').then((m) => m.ShopLayout),
    children: [
      ...SHOP_ROUTES,
      {
        path: 'perfil',
        canMatch: [nonAdminMatch],
        canActivate: [authGuard],
        loadChildren: () => import('./features/profile/profile.routes').then((m) => m.PROFILE_ROUTES),
      },
      {
        path: 'carrito',
        // El admin no compra: para él la ruta no existe.
        canMatch: [nonAdminMatch],
        canActivate: [authGuard],
        loadChildren: () => import('./features/cart/cart.routes').then((m) => m.CART_ROUTES),
      },
    ],
  },
  {
    path: '',
    loadComponent: () => import('./layouts/main-layout/main-layout').then((m) => m.MainLayout),
    canActivate: [authGuard],
    children: [
      {
        path: 'inicio',
        canActivate: [adminGuard],
        loadChildren: () => import('./features/dashboard/dashboard.routes').then((m) => m.DASHBOARD_ROUTES),
      },
      {
        path: 'perfil',
        canMatch: [adminMatch],
        loadChildren: () => import('./features/profile/profile.routes').then((m) => m.ADMIN_PROFILE_ROUTES),
      },
      {
        path: 'impresiones',
        canActivate: [adminGuard],
        loadChildren: () =>
          import('./features/impresions/impresions.routes').then((m) => m.IMPRESIONS_ROUTES),
      },
      {
        path: 'admin/categories',
        canActivate: [adminGuard],
        loadChildren: () => import('./features/categories/categories.routes').then((m) => m.CATEGORIES_ROUTES),
      },
      {
        path: 'admin/materials',
        canActivate: [adminGuard],
        loadChildren: () => import('./features/materials/materials.routes').then((m) => m.MATERIALS_ROUTES),
      },
      {
        path: 'admin/print-variants',
        canActivate: [adminGuard],
        loadChildren: () => import('./features/print-variants/print-variants.routes').then((m) => m.PRINT_VARIANTS_ROUTES),
      },
      {
        path: 'admin/roles',
        canActivate: [adminGuard],
        loadChildren: () => import('./features/roles/roles.routes').then((m) => m.ROLES_ROUTES),
      },
      {
        path: 'admin/users',
        canActivate: [adminGuard],
        loadChildren: () => import('./features/users/users.routes').then((m) => m.USERS_ROUTES),
      },
      {
        path: 'admin/orders',
        canActivate: [adminGuard],
        loadChildren: () => import('./features/orders/orders.routes').then((m) => m.ORDERS_ROUTES),
      },
      {
        path: 'admin/coupons',
        canActivate: [adminGuard],
        loadChildren: () => import('./features/coupons/coupons.routes').then((m) => m.COUPONS_ROUTES),
      },
      {
        path: 'admin/audit',
        canActivate: [adminGuard],
        loadChildren: () => import('./features/audit/audit.routes').then((m) => m.AUDIT_ROUTES),
      },
      {
        path: 'admin/reviews',
        canActivate: [adminGuard],
        loadChildren: () => import('./features/reviews/reviews.routes').then((m) => m.REVIEWS_ROUTES),
      },
      {
        path: '**',
        loadComponent: () =>
          import('./shared/components/not-found/not-found').then((m) => m.NotFound),
        title: 'Página no encontrada | Fusions3D',
      },
    ],
  },
];
