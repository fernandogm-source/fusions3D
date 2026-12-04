import Swal from 'sweetalert2';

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
