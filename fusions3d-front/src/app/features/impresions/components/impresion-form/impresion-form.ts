import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { CategoriesService } from '../../../../core/services/categories.service';
import { Category, PrintCategory } from '../../../../core/models/category.model';
import {
  Impresion,
  ImpresionCreatePayload,
  ImpresionStatus,
} from '../../../../core/models/impresion.model';

/** Imagen en edición: el orden de la lista es su posición en la ficha y en el catálogo. */
interface ImageDraft {
  /** Identificador local para que Angular siga cada fila al reordenar. */
  key: number;
  imageUrl: string;
  altText: string;
  isCover: boolean;
}

const ALT_MAX = 150;
import { ImpresionesService } from '../../../../core/services/impresiones.service';
import {
  getControlErrorMessage,
} from '../../../../shared/utils/custom-validators';
import { showError } from '../../../../shared/utils/alert.util';

/**
 * Formulario reutilizable (Reactive Forms) para crear y editar impresiones.
 * - `initialValue`: valores iniciales (modo edición).
 * - `formSubmit`: emite el payload validado.
 */
@Component({
  selector: 'app-impresion-form',
  imports: [ReactiveFormsModule, RouterLink, CdkDropList, CdkDrag, CdkDragHandle],
  templateUrl: './impresion-form.html',
})
export class ImpresionForm {
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly categoriesService = inject(CategoriesService);
  private readonly impresionesService = inject(ImpresionesService);

  readonly initialValue = input<Impresion | null>(null);
  readonly submitLabel = input('Crear impresión');
  readonly cancelUrl = input<string>('/impresiones');
  readonly submitting = input(false);
  /** En edición se permite además el estado "suspended" */
  readonly isEdit = input(false);

  readonly formSubmit = output<ImpresionCreatePayload>();
  protected readonly categories = signal<PrintCategory[]>([]);
  protected readonly images = signal<ImageDraft[]>([]);
  protected readonly altMax = ALT_MAX;
  private nextKey = 0;
  protected readonly generatingDescription = signal(false);

  protected readonly statusOptions = computed<{ value: ImpresionStatus; label: string }[]>(() => {
    const base = [
      { value: 'draft' as ImpresionStatus, label: 'Borrador' },
      { value: 'published' as ImpresionStatus, label: 'Publicado' },
      { value: 'archived' as ImpresionStatus, label: 'Archivado' },
    ];
    return this.isEdit() ? [...base, { value: 'suspended' as ImpresionStatus, label: 'Suspendido' }] : base;
  });

  protected readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(150)]],
    description: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(2000)]],
    categoryId: ['', [Validators.required]],
    status: ['draft' as ImpresionStatus, [Validators.required]],
  });

  constructor() {
    void firstValueFrom(this.categoriesService.getActive())
      .then((categories: Category[]) => this.categories.set(categories))
      .catch(() => showError('No se pudieron cargar las categorías.'));

    // Cuando llega el valor inicial (p. ej. carga asíncrona en edición),
    // rellenamos el formulario.
    effect(() => {
      const value = this.initialValue();
      if (value) {
        this.form.patchValue({
          name: value.name,
          description: value.description,
          categoryId: typeof value.categoryId === 'string' ? value.categoryId : value.categoryId?._id ?? '',
          status: value.status,
        });
        const sorted = [...(value.images ?? [])].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
        const coverIndex = Math.max(0, sorted.findIndex((image) => image.isCover));
        this.images.set(sorted.map((image, index) => ({
          key: this.nextKey++,
          imageUrl: image.imageUrl,
          // El texto por defecto (el nombre de la impresión) se deja vacío para que se vea que falta.
          altText: image.altText && image.altText !== value.name ? image.altText : '',
          isCover: index === coverIndex,
        })));
      }
    });
  }

  protected hasError(controlName: string): boolean {
    const control = this.form.get(controlName);
    return !!control && control.invalid && (control.dirty || control.touched);
  }

  protected errorMessage(controlName: string, label: string): string | null {
    return getControlErrorMessage(this.form.get(controlName), label);
  }

  protected generateDescription(): void {
    const name = this.form.controls.name.value.trim();

    if (!name || this.generatingDescription()) {
      this.form.controls.name.markAsTouched();
      showError('Escribe el nombre de la impresión antes de generar la descripción.');
      return;
    }

    const categoryName = this.categories().find((category) => category._id === this.form.controls.categoryId.value)?.name;

    if (!categoryName) {
      this.form.controls.categoryId.markAsTouched();
      showError('Necesitas seleccionar una categoría para generar la descripción con IA.');
      return;
    }

    this.generatingDescription.set(true);

    firstValueFrom(this.impresionesService.describeWithAi({ name, category: categoryName }))
      .then((result) => {
        this.form.controls.description.setValue(result.description.slice(0, 2000));
        this.form.controls.description.markAsDirty();
      })
      .catch(() => showError('No se pudo generar la descripción. Inténtalo de nuevo en unos minutos.'))
      .finally(() => this.generatingDescription.set(false));
  }

  protected addImage(): void {
    this.images.update((images) => [
      ...images,
      { key: this.nextKey++, imageUrl: '', altText: '', isCover: images.length === 0 },
    ]);
  }

  protected updateImage(index: number, field: 'imageUrl' | 'altText', event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.images.update((images) => images.map((image, current) => (current === index ? { ...image, [field]: value } : image)));
  }

  /** Solo puede haber una portada. */
  protected setCover(index: number): void {
    this.images.update((images) => images.map((image, current) => ({ ...image, isCover: current === index })));
  }

  protected removeImage(index: number): void {
    this.images.update((images) => {
      const next = images.filter((_, current) => current !== index);
      // Si se quita la portada, pasa a serlo la primera.
      if (next.length && !next.some((image) => image.isCover)) next[0] = { ...next[0], isCover: true };
      return next;
    });
  }

  /** Arrastrar y soltar para cambiar el orden. */
  protected dropImage(event: CdkDragDrop<ImageDraft[]>): void {
    if (event.previousIndex === event.currentIndex) return;
    this.images.update((images) => {
      const next = [...images];
      moveItemInArray(next, event.previousIndex, event.currentIndex);
      return next;
    });
  }

  /** Alternativa al arrastre accesible con teclado. */
  protected moveImage(index: number, offset: -1 | 1): void {
    const target = index + offset;
    if (target < 0 || target >= this.images().length) return;
    this.images.update((images) => {
      const next = [...images];
      moveItemInArray(next, index, target);
      return next;
    });
  }

  protected isPreviewableUrl(value: string): boolean {
    return this.isHttpUrl(value.trim());
  }

  protected onSubmit(): void {
    if (this.form.invalid || this.submitting()) {
      this.form.markAllAsTouched();
      return;
    }

    const raw = this.form.getRawValue();
    const drafts = this.images().filter((image) => image.imageUrl.trim());
    if (drafts.some((image) => !this.isHttpUrl(image.imageUrl.trim()))) {
      showError('Introduce URLs de imagen válidas que empiecen por http:// o https://.');
      return;
    }
    if (drafts.some((image) => image.altText.trim().length > ALT_MAX)) {
      showError(`El texto alternativo no puede superar los ${ALT_MAX} caracteres.`);
      return;
    }

    const coverIndex = Math.max(0, drafts.findIndex((image) => image.isCover));
    const images = drafts.map((image, index) => ({
      imageUrl: image.imageUrl.trim(),
      ...(image.altText.trim() ? { altText: image.altText.trim() } : {}),
      isCover: index === coverIndex,
    }));

    const payload: ImpresionCreatePayload = {
      name: raw.name.trim(),
      description: raw.description.trim(),
      categoryId: raw.categoryId,
      status: raw.status,
      images,
    };

    this.formSubmit.emit(payload);
  }

  private isHttpUrl(value: string): boolean {
    try {
      const url = new URL(value);
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      return false;
    }
  }
}
