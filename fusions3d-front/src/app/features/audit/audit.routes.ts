import { Routes } from '@angular/router';

export const AUDIT_ROUTES: Routes = [
  { path: '', loadComponent: () => import('./pages/audit-logs/audit-logs').then((m) => m.AuditLogsPage), title: 'Auditoría | Fusions3D' },
];
