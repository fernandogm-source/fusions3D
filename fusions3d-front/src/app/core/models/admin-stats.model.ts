import { FulfillmentStatus } from './checkout.model';

export type StatsRange = '7d' | '30d' | '90d' | '12m';

export interface Kpi {
  value: number;
  /** Variación en % respecto al periodo anterior (null si antes era 0). */
  change: number | null;
}

interface CatalogCount {
  total: number;
  active: number;
}

/** Métricas del inicio del panel (`/api/admin/stats`). */
export interface AdminStats {
  range: StatsRange;
  from: string;
  to: string;
  kpis: {
    revenue: Kpi;
    orders: Kpi;
    paidOrders: Kpi;
    averageOrder: Kpi;
    newUsers: Kpi;
    discounts: Kpi;
    estimatedProfit: Kpi;
  };
  sales: { unit: 'day' | 'month'; points: { key: string; revenue: number; orders: number }[] };
  ordersByStatus: {
    payment: { pending: number; paid: number; cancelled: number };
    fulfillment: Record<FulfillmentStatus, number>;
  };
  fulfillment: {
    count: number;
    oldest: {
      id: string;
      code: string;
      amount: number;
      fulfillmentStatus: FulfillmentStatus;
      createdAt: string;
      user: { id: string; email: string; username: string } | null;
    }[];
  };
  topVariants: { variantId: string; sku: string | null; printName: string | null; color: string | null; units: number; revenue: number }[];
  topCategories: { categoryId: string | null; name: string; units: number; revenue: number }[];
  ratings: {
    average: number;
    total: number;
    inPeriod: number;
    latest: { id: string; rating: number; comment: string; createdAt: string; username: string | null; printName: string | null; printId: string | null }[];
  };
  topCoupons: { couponId: string; code: string; uses: number; discount: number }[];
  catalog: {
    prints: CatalogCount;
    categories: CatalogCount;
    materials: CatalogCount;
    variants: CatalogCount;
    roles: CatalogCount;
    users: CatalogCount;
  };
}
