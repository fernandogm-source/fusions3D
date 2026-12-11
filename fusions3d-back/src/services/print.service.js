const repository = require('../repositories/print.repository');
const Category = require('../models/category.model');
const { AppError } = require('../utils/app.error');
const { generateSlug } = require('../utils/slug.util');
const { attachDependencyIssues } = require('../utils/dependency-issues.util');
const { buildSort, buildViewFilter, searchRegex, toPage, toSkipLimit } = require('../utils/pagination.util');
const dependencyRestriction = require('./dependency-restriction.service');
const identifiers = require('./variant-identifiers.service');
const audit = require('./audit.service');
const { runBulk } = require('./bulk.service');

const ENTITY = 'Print';

const DEPENDENCIES = [{
  field: 'categoryId',
  missingMessage: 'No tiene una categoría válida asignada',
  deletedMessage: 'La categoría asignada está eliminada',
  inactiveMessage: 'La categoría asignada está desactivada'
}];

class PrintService {
  async getAll() {
    return attachDependencyIssues(await repository.findAll(), DEPENDENCIES);
  }

  async getSoftDeleted() {
    return attachDependencyIssues(await repository.findSoftDeleted(), DEPENDENCIES);
  }

  async getPage({ search, view, page, limit, sort, dir, categoryId, status, isActive }) {
    const filter = buildViewFilter(view);
    if (search) filter.name = searchRegex(search);
    if (categoryId) filter.categoryId = categoryId;
    if (status) filter.status = status;
    if (isActive !== undefined) filter.isActive = isActive;

    const [items, total] = await Promise.all([
      repository.findPage(filter, { ...toSkipLimit(page, limit), sort: buildSort(sort, dir) }),
      repository.countPage(filter)
    ]);

    return toPage(attachDependencyIssues(items, DEPENDENCIES), total, page, limit);
  }

  async getById(id) {
    const print = await repository.findById(id);

    if (!print) {
      throw new AppError('Impresión no encontrada', 404, 'PRINT_NOT_FOUND');
    }

    return print;
  }

  async getBySlug(slug) {
    const print = await repository.findBySlug(slug);

    if (!print) {
      throw new AppError('Impresión no encontrada', 404, 'PRINT_NOT_FOUND');
    }

    return print;
  }

  async create(data) {
    await this.ensureCategoryExists(data.categoryId);
    const { images = [], ...printData } = data;
    const slug = await generateSlug(printData.name);
    const print = await repository.create({ ...printData, slug });

    if (images.length > 0) {
      await repository.replaceImages(print._id, images, print.name);
    }

    const created = await repository.findById(print._id);
    await audit.record({ action: 'create', entity: ENTITY, entityId: print._id, after: created });
    return created;
  }

  async update(id, body) {
    const cleanData = { ...body };
    const images = cleanData.images;
    delete cleanData.images;
    delete cleanData._id;
    delete cleanData.createdAt;
    delete cleanData.deletedAt;

    if (cleanData.categoryId !== undefined) {
      await this.ensureCategoryExists(cleanData.categoryId);
    }

    if (cleanData.name) {
      cleanData.slug = await generateSlug(cleanData.name);
    }

    cleanData.updatedAt = new Date();

    const previous = await repository.findById(id);
    const print = await repository.updateById(id, cleanData);

    if (!print) {
      throw new AppError('Impresión no encontrada', 404, 'PRINT_NOT_FOUND');
    }

    if (previous && (print.name !== previous.name || print.slug !== previous.slug)) {
      await identifiers.refreshForPrint(id);
    }

    let result = print;
    if (images !== undefined) {
      await repository.replaceImages(id, images, print.name);
      result = await repository.findById(id);
    }

    await audit.record({ action: 'update', entity: ENTITY, entityId: id, before: previous, after: result });
    return result;
  }

  async setActive(id) {
    const print = await this.findWithDeletedOrFail(id);
    return this.applyActive(print, !print.isActive);
  }

  /** Activa o desactiva sin alternar: si ya está en ese estado no hace nada (acciones en bloque). */
  async setActiveTo(id, active) {
    const print = await this.findWithDeletedOrFail(id);
    if (print.isActive === active) return print;
    return this.applyActive(print, active);
  }

  async applyActive(print, newActive) {
    if (print.deletedAt) {
      throw new AppError('No se puede activar una impresión eliminada', 400, 'PRINT_DELETED');
    }

    if (newActive) {
      await this.ensureCategoryExists(print.categoryId);
    } else {
      await dependencyRestriction.assertPrintHasNoVariants(print._id);
    }
    const updated = await repository.setActiveById(print._id, newActive);
    await audit.record({
      action: newActive ? 'activate' : 'deactivate',
      entity: ENTITY,
      entityId: print._id,
      before: { isActive: print.isActive },
      after: { isActive: newActive },
      entityLabel: print.name
    });

    return updated;
  }

  async findWithDeletedOrFail(id) {
    const print = await repository.findByIdWithDeleted(id);

    if (!print) {
      throw new AppError('Impresión no encontrada', 404, 'PRINT_NOT_FOUND');
    }

    return print;
  }

  async bulk(body, requesterId) {
    return runBulk(this, body, requesterId);
  }

  async softDelete(id) {
    const existing = await repository.findById(id);

    if (!existing) {
      throw new AppError('Impresión no encontrada', 404, 'PRINT_NOT_FOUND');
    }

    if (existing.deletedAt) {
      throw new AppError('La impresión ya está eliminada', 409, 'ALREADY_DELETED');
    }

    await dependencyRestriction.assertPrintHasNoVariants(id);
    const print = await repository.softDelete(id);
    await audit.record({ action: 'soft_delete', entity: ENTITY, entityId: id, entityLabel: existing.name });

    return { message: 'Impresión eliminada correctamente', data: print };
  }

  async getActive() {
    return attachDependencyIssues(await repository.findByActive(true), DEPENDENCIES);
  }

  async getInactive() {
    return attachDependencyIssues(await repository.findByActive(false), DEPENDENCIES);
  }

  async restore(id) {
    const print = await repository.findByIdWithDeleted(id);

    if (!print) {
      throw new AppError('Impresión no encontrada', 404, 'PRINT_NOT_FOUND');
    }

    if (!print.deletedAt) {
      throw new AppError('La impresión no está eliminada', 400, 'NOT_DELETED');
    }

    const restored = await repository.restoreById(id);
    await audit.record({ action: 'restore', entity: ENTITY, entityId: id, entityLabel: print.name });

    return { message: 'Impresión restaurada correctamente', data: restored };
  }

  async ensureCategoryExists(categoryId) {
    const category = await Category.findOne({
      _id: categoryId,
      deletedAt: null,
      isActive: true
    }).select('_id').lean();

    if (!category) {
      throw new AppError(
        'La categoría asignada no existe, está eliminada o desactivada',
        409,
        'DEPENDENCY_UNAVAILABLE'
      );
    }
  }
}

module.exports = new PrintService();
