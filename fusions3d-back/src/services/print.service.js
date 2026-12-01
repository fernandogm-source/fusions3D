const repository = require('../repositories/print.repository');
const Category = require('../models/category.model');
const { AppError } = require('../utils/app.error');
const { generateSlug } = require('../utils/slug.util');
const { attachDependencyIssues } = require('../utils/dependency-issues.util');
const { escapeRegex } = require('../utils/search.util');
const dependencyRestriction = require('./dependency-restriction.service');
const identifiers = require('./variant-identifiers.service');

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

  async getPage({ search, view, page, limit }) {
    const filter = { deletedAt: view === 'trash' ? { $ne: null } : null };

    if (search) {
      filter.name = { $regex: escapeRegex(search), $options: 'i' };
    }

    const [items, total] = await Promise.all([
      repository.findPage(filter, { skip: (page - 1) * limit, limit }),
      repository.countPage(filter)
    ]);

    return { items: attachDependencyIssues(items, DEPENDENCIES), total, page, limit };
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

    return repository.findById(print._id);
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

    const previous = await repository.findByIdWithDeleted(id);
    const print = await repository.updateById(id, cleanData);

    if (!print) {
      throw new AppError('Impresión no encontrada', 404, 'PRINT_NOT_FOUND');
    }

    if (previous && (print.name !== previous.name || print.slug !== previous.slug)) {
      await identifiers.refreshForPrint(id);
    }

    if (images !== undefined) {
      await repository.replaceImages(id, images, print.name);
      return repository.findById(id);
    }

    return print;
  }

  async setActive(id) {
    const print = await repository.findByIdWithDeleted(id);

    if (!print) {
      throw new AppError('Impresión no encontrada', 404, 'PRINT_NOT_FOUND');
    }

    if (print.deletedAt) {
      throw new AppError('No se puede activar una impresión eliminada', 400, 'PRINT_DELETED');
    }

    const newActive = !print.isActive;
    if (newActive) {
      await this.ensureCategoryExists(print.categoryId);
    } else {
      await dependencyRestriction.assertPrintHasNoVariants(id);
    }
    const updated = await repository.setActiveById(id, newActive);

    return updated;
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
