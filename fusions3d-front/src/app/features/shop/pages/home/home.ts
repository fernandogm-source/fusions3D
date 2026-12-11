import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { Carousel } from '../../../../shared/components/carousel/carousel';
import {
  AnimatedGradientText,
  AuroraText,
  BorderBeam,
  MagicCard,
  Marquee,
  NumberTicker,
  ShimmerFx,
  ShineBorder,
} from '../../../../shared/components/magic';
import { formatRangoPrecio } from '../../../../shared/utils/format.util';
import { placeholderImage } from '../../../../shared/utils/placeholder-image.util';
import { CategoryCard } from '../../components/category-card/category-card';
import { PrintCard } from '../../components/print-card/print-card';
import { ShopHomeStore } from '../../store/shop-home.store';

interface Feature {
  title: string;
  text: string;
  icon: 'layers' | 'palette' | 'printer' | 'truck';
}

/** Portada pública: hero, cifras, materiales/colores en marquee, ventajas y carruseles. */
@Component({
  selector: 'app-shop-home',
  imports: [
    RouterLink,
    Carousel,
    CategoryCard,
    PrintCard,
    ErrorState,
    AnimatedGradientText,
    AuroraText,
    BorderBeam,
    MagicCard,
    Marquee,
    NumberTicker,
    ShimmerFx,
    ShineBorder,
  ],
  providers: [ShopHomeStore],
  templateUrl: './home.html',
})
export class ShopHomePage {
  protected readonly store = inject(ShopHomeStore);

  constructor() {
    void this.store.load();
  }

  protected retry(): void {
    void this.store.load();
  }

  /** Cifras de la tienda para la franja de estadísticas. */
  protected readonly stats = computed(() => {
    const home = this.store.home();
    if (!home) return null;
    return [
      { label: 'Impresiones', value: home.categories.reduce((total, c) => total + c.count, 0) },
      { label: 'Categorías', value: home.categories.length },
      { label: 'Materiales', value: home.materials.length },
      { label: 'Colores', value: home.colors.length },
    ];
  });

  /** Hasta 3 impresiones recientes para el escaparate del hero. */
  protected readonly showcase = computed(() =>
    (this.store.home()?.latestPrints ?? []).slice(0, 3).map((print) => ({
      slug: print.slug,
      name: print.name,
      category: print.categoryName,
      price: formatRangoPrecio(print.minPrice, print.maxPrice),
      image: print.cover?.imageUrl || placeholderImage(print.slug, print.name),
    })),
  );

  protected readonly features: Feature[] = [
    { title: 'Elige el material', text: 'Desde PLA ligero hasta resinas de alto detalle, según el uso que le vayas a dar.', icon: 'layers' },
    { title: 'Tu color favorito', text: 'Cada impresión está disponible en distintos colores y acabados.', icon: 'palette' },
    { title: 'Impreso bajo pedido', text: 'Fabricamos cada pieza cuando la pides: sin stock parado, sin desperdicio.', icon: 'printer' },
    { title: 'Pago seguro', text: 'Compra con tarjeta de forma segura y sigue el estado de tu pedido desde tu perfil.', icon: 'truck' },
  ];
}
