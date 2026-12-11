import { HttpErrorResponse } from '@angular/common/http';

/** Descarga un archivo recibido como Blob (p. ej. una factura PDF) con el nombre indicado. */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Los errores de una petición con `responseType: 'blob'` llegan como Blob: se convierten al JSON
 * de la API para poder mostrar su mensaje con `getErrorMessage`.
 */
export async function readBlobError(error: unknown): Promise<unknown> {
  if (error instanceof HttpErrorResponse && error.error instanceof Blob) {
    try {
      return new HttpErrorResponse({
        error: JSON.parse(await error.error.text()),
        status: error.status,
        statusText: error.statusText,
        url: error.url ?? undefined,
      });
    } catch {
      return error;
    }
  }
  return error;
}
