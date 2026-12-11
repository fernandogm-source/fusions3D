import { Component } from '@angular/core';

/**
 * Efecto interno del Shimmer Button (port de Magic UI).
 * Uso: <a class="btn-shimmer group" ...><app-shimmer-fx />Texto</a>
 */
@Component({
  selector: 'app-shimmer-fx',
  host: { class: 'contents', 'aria-hidden': 'true' },
  template: `
    <span class="shimmer-spark-container"><span class="shimmer-spark"></span></span>
    <span class="shimmer-highlight"></span>
  `,
})
export class ShimmerFx {}
