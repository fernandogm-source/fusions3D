const repository = require('../repositories/category.repository');
const Category = require('../models/category.model');
const { AppError } = require('../utils/app.error');
const { generateSlug } = require('../utils/slug.util');
const { buildSort, buildViewFilter, searchRegex, toPage, toSkipLimit } = require('../utils/pagination.util');
const dependencyRestriction = require('./dependency-restriction.service');
const audit = require('./audit.service');
const { runBulk } = require('./bulk.service');

const ENTITY = 'Category';

class CategoryService {
  async getAll() {
    return repository.findAll();
  }

  async getSoftDeleted() {
    return repository.findSoftDeleted();
  }

  async getPage({ search, view, page, limit, sort, dir, status, isActive }) {
    const filter = buildViewFilter(view);
    if (search) filter.name = searchRegex(search);
    if (status) filter.status = status;
    if (isActive !== undefined) filter.isActive = isActive;

    const [items, total] = await Promise.all([
      repository.findPage(filter, { ...toSkipLimit(page, limit), sort: buildSort(sort, dir) }),
      repository.countPage(filter)
    ]);

    return toPage(items, total, page, limit);
  }

  async getById(id) {
    const category = await repository.findById(id);

    if (!category) {
      throw new AppError('Categoría no encontrada', 404, 'CATEGORY_NOT_FOUND');
    }

    return category;
  }

  async getBySlug(slug) {
    const category = await repository.findBySlug(slug);

    if (!category) {
      throw new AppError('Categoría no encontrada', 404, 'CATEGORY_NOT_FOUND');
    }

    return category;
  }

  async create(data) {
    const slug = await generateSlug(data.name, Category);
    const category = await repository.create({ ...data, slug });
    await audit.record({ action: 'create', entity: ENTITY, entityId: category._id, after: category.toObject() });
    return category;
  }

  async update(id, body) {
    const cleanData = { ...body };
    delete cleanData._id;
    delete cleanData.deletedAt;

    if (cleanData.name) {
      cleanData.slug = await generateSlug(cleanData.name, Category);
    }

    const previous = await repository.findById(id);
    const category = await repository.updateById(id, cleanData);

    if (!category) {
      throw new AppError('Categoría no encontrada', 404, 'CATEGORY_NOT_FOUND');
    }

    await audit.record({ action: 'update', entity: ENTITY, entityId: id, before: previous, after: category });
    return category;
  }

  async setActive(id) {
    const category = await repository.findByIdWithDeleted(id);

    if (!category) {
      throw new AppError('Categoría no encontrada', 404, 'CATEGORY_NOT_FOUND');
    }

    return this.applyActive(category, !category.isActive);
  }

  /** Activa o desactiva sin alternar: si ya está en ese estado no hace nada (acciones en bloque). */
  async setActiveTo(id, active) {
    const category = await repository.findByIdWithDeleted(id);

    if (!category) {
      throw new AppError('Categoría no encontrada', 404, 'CATEGORY_NOT_FOUND');
    }

    if (category.isActive === active) return category;
    return this.applyActive(category, active);
  }

  async applyActive(category, newActive) {
    if (category.deletedAt) {
      throw new AppError('No se puede activar una categoría eliminada', 400, 'CATEGORY_DELETED');
    }

    if (!newActive) {
      await dependencyRestriction.assertCategoryHasNoPrints(category._id);
    }

    const updated = await repository.setActiveById(category._id, newActive);
    await audit.record({
      action: newActive ? 'activate' : 'deactivate',
      entity: ENTITY,
      entityId: category._id,
      before: { isActive: category.isActive },
      after: { isActive: newActive },
      entityLabel: category.name
    });
    return updated;
  }

  async softDelete(id) {
    const existing = await repository.findById(id);

    if (!existing) {
      throw new AppError('Categoría no encontrada', 404, 'CATEGORY_NOT_FOUND');
    }

    if (existing.deletedAt) {
      throw new AppError('La categoría ya está eliminada', 409, 'ALREADY_DELETED');
    }

    await dependencyRestriction.assertCategoryHasNoPrints(id);
    const category = await repository.softDelete(id);
    await audit.record({ action: 'soft_delete', entity: ENTITY, entityId: id, entityLabel: existing.name });

    return { message: 'Categoría eliminada correctamente', data: category };
  }

  async getActive() {
    return repository.findByActive(true);
  }

  async getInactive() {
    return repository.findByActive(false);
  }

  async restore(id) {
    const category = await repository.findByIdWithDeleted(id);

    if (!category) {
      throw new AppError('Categoría no encontrada', 404, 'CATEGORY_NOT_FOUND');
    }

    if (!category.deletedAt) {
      throw new AppError('La categoría no está eliminada', 400, 'NOT_DELETED');
    }

    const restored = await repository.restoreById(id);
    await audit.record({ action: 'restore', entity: ENTITY, entityId: id, entityLabel: category.name });

    return { message: 'Categoría restaurada correctamente', data: restored };
  }

  async bulk(body, requesterId) {
    return runBulk(this, body, requesterId);
  }
}

module.exports = new CategoryService();
