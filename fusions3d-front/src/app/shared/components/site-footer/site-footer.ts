import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/** Pie de página compartido por los layouts público y de gestión. */
@Component({
  selector: 'app-site-footer',
  imports: [RouterLink],
  host: { class: 'block' },
  template: `
    <footer class="relative mt-16 overflow-hidden border-t border-line/70">
      <div class="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/50 to-transparent" aria-hidden="true"></div>
      <div class="mx-auto flex w-full max-w-7xl flex-col gap-8 px-4 py-10 sm:px-6 md:flex-row md:items-start md:justify-between lg:px-8">
        <div class="flex max-w-xs flex-col gap-3">
          <a routerLink="/" class="flex items-center gap-2.5" aria-label="Fusions3D - Inicio">
            <span class="grid h-7 w-7 place-items-center rounded-md bg-gradient-to-br from-brand to-brand-dark">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" class="h-4 w-4 text-white" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" d="M21 7.5l-9-5.25L3 7.5m18 0l-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25m0-9v9" />
              </svg>
            </span>
            <span class="font-display text-[1rem] font-semibold tracking-tight text-ink">Fusions<span class="text-brand">3D</span></span>
          </a>
          <p class="text-sm leading-relaxed text-ink-faint">
            Objetos únicos impresos en 3D, capa a capa. Elige material, color y acabado.
          </p>
        </div>

        <nav class="grid grid-cols-2 gap-x-16 gap-y-2 text-sm" aria-label="Pie de página">
          <p class="col-span-2 mb-1 text-xs font-medium uppercase tracking-widest text-ink-faint sm:col-span-1">Tienda</p>
          <p class="mb-1 hidden text-xs font-medium uppercase tracking-widest text-ink-faint sm:block">Cuenta</p>
          <a routerLink="/" class="text-ink-muted transition-colors hover:text-ink">Inicio</a>
          <a routerLink="/perfil" class="text-ink-muted transition-colors hover:text-ink">Mi perfil</a>
          <a routerLink="/shop" class="text-ink-muted transition-colors hover:text-ink">Catálogo</a>
          <a routerLink="/carrito" class="text-ink-muted transition-colors hover:text-ink">Carrito</a>
        </nav>
      </div>

      <div class="border-t border-line/60">
        <div class="mx-auto flex w-full max-w-7xl flex-col items-center justify-between gap-2 px-4 py-5 text-xs text-ink-faint sm:flex-row sm:px-6 lg:px-8">
          <p>© {{ year }} Fusions3D — Objetos impresos en 3D</p>
          <p class="flex items-center gap-2">
            <span class="relative flex h-2 w-2">
              <span class="absolute inline-flex h-full w-full animate-ping rounded-full bg-success/60"></span>
              <span class="relative inline-flex h-2 w-2 rounded-full bg-success"></span>
            </span>
            Impresoras en marcha
          </p>
        </div>
      </div>

      <p
        class="pointer-events-none select-none bg-gradient-to-b from-white/[0.06] to-transparent bg-clip-text text-center font-display text-[18vw] font-bold leading-[0.8] tracking-tighter text-transparent lg:text-[220px]"
        aria-hidden="true"
      >FUSIONS3D</p>
    </footer>
  `,
})
export class SiteFooter {
  protected readonly year = new Date().getFullYear();
}
