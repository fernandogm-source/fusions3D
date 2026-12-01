import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { finalize } from 'rxjs';
import { LoadingService, SKIP_GLOBAL_LOADER } from '../services/loading.service';

/**
 * Muestra el indicador global de carga mientras haya
 * peticiones HTTP en curso (contador de peticiones pendientes).
 * Las peticiones con `SKIP_GLOBAL_LOADER` no lo activan.
 */
export const loadingInterceptor: HttpInterceptorFn = (req, next) => {
  if (req.context.get(SKIP_GLOBAL_LOADER)) return next(req);

  const loadingService = inject(LoadingService);

  loadingService.show();

  return next(req).pipe(finalize(() => loadingService.hide()));
};
