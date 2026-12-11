import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ShopChat } from '../../shared/components/shop-chat/shop-chat';
import { SiteFooter } from '../../shared/components/site-footer/site-footer';
import { StoreHeader } from '../../shared/components/store-header/store-header';

/** Layout público de la tienda: cabecera compartida, contenido, pie y chat. No requiere sesión. */
@Component({
  selector: 'app-shop-layout',
  imports: [RouterOutlet, StoreHeader, ShopChat, SiteFooter],
  templateUrl: './shop-layout.html',
})
export class ShopLayout {}
