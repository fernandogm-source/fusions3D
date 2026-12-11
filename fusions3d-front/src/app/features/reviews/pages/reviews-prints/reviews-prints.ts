import { DecimalPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { debounceTime, distinctUntilChanged, Subject } from 'rxjs';
import { AdminReviewPrint } from '../../../../core/models/admin-review.model';
import { ADMIN_PAGE_LIMIT } from '../../../../core/models/page.model';
import { AdminReviewPrintsSort, AdminReviewsService } from '../../../../core/services/admin-reviews.service';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { Pagination } from '../../../../shared/components/pagination/pagination';
import { getErrorMessage } from '../../../../shared/utils/error-message.util';
import { parseAdminListQuery, toAdminListParams } from '../../../../shared/utils/admin-list-query.util';

const SORTS: AdminReviewPrintsSort[] = ['name', 'rating_desc', 'rating_asc', 'reviews_desc', 'reviews_asc'];

interface ReviewPrintsQuery {
  search: string;
  page: number;
  sort: AdminReviewPrintsSort;
}

/**
 * Primer nivel del panel de comentarios: impresiones con valoraciones.
 * La URL (`search`, `page`, `sort`) es la fuente de verdad; las peticiones antiguas se descartan.
 */
@Component({
  selector: 'app-reviews-prints',
  imports: [DecimalPipe, EmptyState, ErrorState, PageHeader, Pagination, RouterLink],
  templateUrl: './reviews-prints.html',
})
export class ReviewsPrintsPage {
  private readonly service = inject(AdminReviewsService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly search$ = new Subject<string>();
  private lastRequest = 0;

  private readonly params = toSignal(this.route.queryParams, { initialValue: this.route.snapshot.queryParams });
  protected readonly query = computed<ReviewPrintsQuery>(() => {
    const params = this.params();
    const { search, page } = parseAdminListQuery(params);
    const sort = SORTS.find((value) => value === params['sort']) ?? 'name';
    return { search, page, sort };
  });
  protected readonly search = computed(() => this.query().search);
  protected readonly page = computed(() => this.query().page);
  protected readonly sort = computed(() => this.query().sort);

  protected readonly prints = signal<AdminReviewPrint[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(false);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly totalPages = computed(() => Math.ceil(this.total() / ADMIN_PAGE_LIMIT));

  constructor() {
    this.search$
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((term) => this.navigate({ search: term, page: 1 }, true));

    toObservable(this.query)
      .pipe(takeUntilDestroyed())
      .subscribe((query) => void this.load(query));
  }

  protected onSearch(value: string): void {
    this.search$.next(value.trim());
  }

  protected onSort(value: string): void {
    this.navigate({ sort: value as AdminReviewPrintsSort, page: 1 });
  }

  protected onPage(page: number): void {
    this.navigate({ page });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  protected retry(): void {
    void this.load(this.query());
  }

  private async load(query: ReviewPrintsQuery): Promise<void> {
    const request = ++this.lastRequest;
    this.loading.set(true);
    this.error.set(null);
    try {
      const data = await this.service.listPrintsPage({
        search: query.search || undefined,
        sort: query.sort,
        page: query.page,
        limit: ADMIN_PAGE_LIMIT,
      });
      if (request !== this.lastRequest) return;

      if (!data.items.length && query.page > 1) {
        this.navigate({ page: Math.max(1, Math.ceil(data.total / ADMIN_PAGE_LIMIT)) }, true);
        return;
      }

      this.prints.set(data.items);
      this.total.set(data.total);
      this.loaded.set(true);
    } catch (error) {
      if (request === this.lastRequest) this.error.set(getErrorMessage(error));
    } finally {
      if (request === this.lastRequest) this.loading.set(false);
    }
  }

  private navigate(changes: Partial<ReviewPrintsQuery>, replaceUrl = false): void {
    const next = { ...this.query(), ...changes };
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { ...toAdminListParams({ search: next.search, page: next.page, trash: false, sort: null, dir: null, filters: {} }), sort: next.sort === 'name' ? null : next.sort },
      replaceUrl,
    });
  }
}
