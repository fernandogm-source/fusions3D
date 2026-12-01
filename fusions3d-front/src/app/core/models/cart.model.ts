import { ShopImage } from './shop.model';

/** Línea del carrito. Los precios los calcula el backend con el precio actual de la variante. */
export interface CartItem {
  variantId: string;
  variantSlug: string;
  sku: string;
  printName: string;
  printSlug: string;
  materialName: string;
  color: string;
  unitPrice: number;
  quantity: number;
  totalPrice: number;
  cover: ShopImage | null;
}

/** Respuesta de `/api/cart`: líneas visibles, totales y versión para detectar cambios desfasados. */
export interface Cart {
  items: CartItem[];
  totalItems: number;
  totalPrice: number;
  version: number;
}

export type CartQuantityAction = 'increment' | 'decrement';
