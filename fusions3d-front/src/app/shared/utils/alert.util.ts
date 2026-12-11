import Swal from 'sweetalert2';
import { BulkResult } from '../../core/models/page.model';

/**
 * SweetAlert2 con el tema oscuro de Fusions3D preaplicado
 * (clases definidas en styles.css).
 */
const themedSwal = Swal.mixin({
  customClass: { popup: 'fusions3d-swal' },
});

/** Avisos en forma de toast arriba a la derecha: no bloquean la pantalla. */
const toastSwal = themedSwal.mixin({
  toast: true,
  position: 'top-end',
  showConfirmButton: false,
  timer: 3500,
  timerProgressBar: true,
});

/** Muestra un mensaje de error sin bloquear la pantalla. */
export function showError(message: string, title?: string): void {
  void toastSwal.fire({
    icon: 'error',
    ...(title ? { title, text: message } : { title: message }),
  });
}

/** Muestra un mensaje de éxito sin bloquear la pantalla. */
export function showSuccess(message: string, title?: string): void {
  void toastSwal.fire({
    icon: 'success',
    ...(title ? { title, text: message } : { title: message }),
  });
}

/** Aviso de éxito centrado en la pantalla con el tick verde; espera a que el usuario lo acepte. */
export async function showSuccessDialog(title: string, text?: string): Promise<void> {
  await themedSwal.fire({
    icon: 'success',
    title,
    text,
    confirmButtonText: 'Aceptar',
  });
}

const BULK_ACTION_LABELS: Record<BulkResult['action'], string> = {
  activate: 'Activar',
  deactivate: 'Desactivar',
  'soft-delete': 'Mover a la papelera',
  restore: 'Restaurar',
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

/**
 * Resultado de una acción en bloque. Si todo ha ido bien es un aviso breve; si alguno ha fallado,
 * un diálogo con la lista de elementos y el motivo de cada fallo.
 */
export function showBulkResult(result: BulkResult, entityPlural: string, labelOf: (id: string) => string): void {
  const total = result.succeeded.length + result.failed.length;
  const done = `${BULK_ACTION_LABELS[result.action]}: aplicado a ${result.succeeded.length} de ${total} ${entityPlural}`;

  if (!result.failed.length) {
    showSuccess(`${done}.`);
    return;
  }

  const items = result.failed
    .map((failure) => `<li><strong>${escapeHtml(labelOf(failure.id))}</strong>: ${escapeHtml(failure.message)}</li>`)
    .join('');

  void themedSwal.fire({
    icon: result.succeeded.length ? 'warning' : 'error',
    title: result.succeeded.length ? 'Acción aplicada en parte' : 'No se ha podido aplicar',
    html: `<p>${escapeHtml(done)}. Motivos de los que no se han cambiado:</p>
      <ul style="text-align:left;margin-top:.75rem;display:grid;gap:.35rem;font-size:.875rem">${items}</ul>`,
    confirmButtonText: 'Entendido',
  });
}

/** Diálogo de confirmación (acciones destructivas). Devuelve true si se confirma. */
export async function confirmAction(options: {
  title: string;
  text: string;
  confirmText?: string;
}): Promise<boolean> {
  const result = await themedSwal.fire({
    icon: 'warning',
    title: options.title,
    text: options.text,
    showCancelButton: true,
    confirmButtonText: options.confirmText ?? 'Confirmar',
    cancelButtonText: 'Cancelar',
    reverseButtons: true,
  });
  return result.isConfirmed;
}
