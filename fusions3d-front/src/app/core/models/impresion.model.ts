import { PrintCategory } from './category.model';
import { PrintImage } from './image.model';
import { DependencyIssue } from './dependency-issue.model';

export type ImpresionStatus = 'published' | 'draft' | 'archived' | 'suspended';

/**
 * Modelo de una impresión 3D tal y como la devuelve la API
 * (colección "prints" de MongoDB).
 */
export interface Impresion {
  _id: string;
  name: string;
  description: string;
  categoryId: string | PrintCategory | null;
  isActive: boolean;
  status: ImpresionStatus;
  slug: string;
  images?: PrintImage[];
  createdAt: string;
  updatedAt: string | null;
  deletedAt: string | null;
  dependencyIssues?: DependencyIssue[];
}

/** Imagen de una impresión al guardarla: el orden del array es su posición. */
export interface ImpresionImagePayload {
  imageUrl: string;
  altText?: string;
  isCover?: boolean;
}

/**
 * Datos necesarios para crear una impresión.
 */
export interface ImpresionCreatePayload {
  name: string;
  description: string;
  categoryId: string;
  status?: ImpresionStatus;
  images?: ImpresionImagePayload[];
}

/**
 * Datos para actualizar una impresión (todos opcionales,
 * pero el backend exige al menos un campo).
 */
export type ImpresionUpdatePayload = Partial<ImpresionCreatePayload>;

/**
 * Datos enviados al asistente IA para generar una descripción.
 */
export interface ImpresionDescribeRequest {
  name: string;
  category: string;
}

/**
 * Borrador de descripción devuelto por el asistente IA.
 */
export interface ImpresionDescription {
  description: string;
  shortDescription: string;
}
