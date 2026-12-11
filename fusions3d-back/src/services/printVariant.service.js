const repository = require('../repositories/printVariant.repository');
const Category = require('../models/category.model');
const Print = require('../models/print.model');
const Material = require('../models/material.model');
const { AppError } = require('../utils/app.error');
const { toSlug } = require('../utils/slug.util');
const { attachDependencyIssues } = require('../utils/dependency-issues.util');
const { escapeRegex } = require('../utils/search.util');
const { buildSort, buildViewFilter, toPage, toSkipLimit } = require('../utils/pagination.util');
const identifiers = require('./variant-identifiers.service');
const audit = require('./audit.service');
const { runBulk } = require('./bulk.service');

const ENTITY = 'PrintVariant';

const DEPENDENCIES = [
  {
    field: 'printId',
    missingMessage: 'No tiene una impresión válida asignada',
    deletedMessage: 'La impresión asociada está eliminada',
    inactiveMessage: 'La impresión asociada está desactivada'
  },
  {
    field: 'materialId',
    missingMessage: 'No tiene un material válido asignado',
    deletedMessage: 'El material asignado está eliminado',
    inactiveMessage: 'El material asignado está desactivado'
  }
];

class PrintVariantService {
  async getAll() {
    return attachDependencyIssues(await repository.findAll(), DEPENDENCIES);
  }

  async getSoftDeleted() {
    return attachDependencyIssues(await repository.findSoftDeleted(), DEPENDENCIES);
  }

  async getPage({ search, view, page, limit, sort, dir, materialId, printId, minPrice, maxPrice, isActive }) {
    const filter = buildViewFilter(view);
    const conditions = [];

    if (search) {
      const printIds = await Print.find({ name: { $regex: escapeRegex(search), $options: 'i' } }).distinct('_id');
      conditions.push({ printId: { $in: printIds } });
    }
    if (printId) conditions.push({ printId });
    if (materialId) filter.materialId = materialId;
    if (isActive !== undefined) filter.isActive = isActive;
    if (minPrice !== undefined || maxPrice !== undefined) {
      filter.salePrice = {};
      if (minPrice !== undefined) filter.salePrice.$gte = minPrice;
      if (maxPrice !== undefined) filter.salePrice.$lte = maxPrice;
    }
    if (conditions.length > 0) filter.$and = conditions;

    const [items, total] = await Promise.all([
      repository.findPage(filter, { ...toSkipLimit(page, limit), sort: buildSort(sort, dir) }),
      repository.countPage(filter)
    ]);

    return toPage(attachDependencyIssues(items, DEPENDENCIES), total, page, limit);
  }

  async getById(id) {
    const variant = await repository.findById(id);

    if (!variant) {
      throw new AppError('Variante no encontrada', 404, 'VARIANT_NOT_FOUND');
    }

    return variant;
  }

  async getBySku(sku) {
    const variant = await repository.findBySku(sku);

    if (!variant) {
      throw new AppError('Variante no encontrada', 404, 'VARIANT_NOT_FOUND');
    }

    return variant;
  }

  async getByPrintId(printId) {
    await this.ensurePrintExists(printId);
    return attachDependencyIssues(await repository.findByPrintId(printId), DEPENDENCIES);
  }

  async create(data) {
    const print = await this.ensurePrintExists(data.printId);
    const material = await this.ensureMaterialExists(data.materialId);

    const { sku, slug } = await identifiers.build({ print, material, color: data.color });
    const colorSlug = toSlug(data.color);

    const variant = await repository.create({ ...data, sku, slug, colorSlug });
    await audit.record({ action: 'create', entity: ENTITY, entityId: variant._id, after: variant });
    return variant;
  }

  async update(id, body) {
    const cleanData = { ...body };
    delete cleanData._id;
    delete cleanData.deletedAt;
    delete cleanData.sku;
    delete cleanData.slug;

    const existing = await repository.findByIdWithDeleted(id);

    if (!existing || existing.deletedAt) {
      throw new AppError('Variante no encontrada', 404, 'VARIANT_NOT_FOUND');
    }

    if (cleanData.color !== undefined) {
      cleanData.color = cleanData.color.trim();
      cleanData.colorSlug = toSlug(cleanData.color);
    }

    const skuInputsChanged =
      (cleanData.printId !== undefined && String(cleanData.printId) !== String(existing.printId)) ||
      (cleanData.materialId !== undefined && String(cleanData.materialId) !== String(existing.materialId)) ||
      (cleanData.color !== undefined && cleanData.color !== existing.color);

    if (skuInputsChanged) {
      const print = await this.ensurePrintExists(cleanData.printId ?? existing.printId);
      const material = await this.ensureMaterialExists(cleanData.materialId ?? existing.materialId);
      const generated = await identifiers.build({
        print,
        material,
        color: cleanData.color ?? existing.color,
        excludeId: id
      });
      cleanData.sku = generated.sku;
      cleanData.slug = generated.slug;
    }

    const variant = await repository.updateById(id, cleanData);

    if (!variant) {
      throw new AppError('Variante no encontrada', 404, 'VARIANT_NOT_FOUND');
    }

    await audit.record({ action: 'update', entity: ENTITY, entityId: id, before: existing, after: variant });
    return variant;
  }

  async setActive(id) {
    const variant = await this.findWithDeletedOrFail(id);
    return this.applyActive(variant, !variant.isActive);
  }

  /** Activa o desactiva sin alternar: si ya está en ese estado no hace nada (acciones en bloque). */
  async setActiveTo(id, active) {
    const variant = await this.findWithDeletedOrFail(id);
    if (variant.isActive === active) return variant;
    return this.applyActive(variant, active);
  }

  async applyActive(variant, newActive) {
    if (variant.deletedAt) {
      throw new AppError('No se puede activar una variante eliminada', 400, 'VARIANT_DELETED');
    }

    if (newActive) {
      await this.ensurePrintExists(variant.printId);
      await this.ensureMaterialExists(variant.materialId);
    }

    const updated = await repository.setActiveById(variant._id, newActive);
    await audit.record({
      action: newActive ? 'activate' : 'deactivate',
      entity: ENTITY,
      entityId: variant._id,
      before: { isActive: variant.isActive },
      after: { isActive: newActive },
      entityLabel: variant.sku
    });
    return updated;
  }

  async findWithDeletedOrFail(id) {
    const variant = await repository.findByIdWithDeleted(id);

    if (!variant) {
      throw new AppError('Variante no encontrada', 404, 'VARIANT_NOT_FOUND');
    }

    return variant;
  }

  async bulk(body, requesterId) {
    return runBulk(this, body, requesterId);
  }

  async softDelete(id) {
    const existing = await repository.findById(id);

    if (!existing) {
      throw new AppError('Variante no encontrada', 404, 'VARIANT_NOT_FOUND');
    }

    const variant = await repository.softDelete(id);
    await audit.record({ action: 'soft_delete', entity: ENTITY, entityId: id, entityLabel: existing.sku });

    return { message: 'Variante eliminada correctamente', data: variant };
  }

  async getActive() {
    return attachDependencyIssues(await repository.findByActive(true), DEPENDENCIES);
  }

  async getInactive() {
    return attachDependencyIssues(await repository.findByActive(false), DEPENDENCIES);
  }

  async restore(id) {
    const variant = await repository.findByIdWithDeleted(id);

    if (!variant) {
      throw new AppError('Variante no encontrada', 404, 'VARIANT_NOT_FOUND');
    }

    if (!variant.deletedAt) {
      throw new AppError('La variante no está eliminada', 400, 'NOT_DELETED');
    }

    const restored = await repository.restoreById(id);
    await audit.record({ action: 'restore', entity: ENTITY, entityId: id, entityLabel: variant.sku });

    return { message: 'Variante restaurada correctamente', data: restored };
  }

  async ensurePrintExists(printId) {
    const print = await Print.findOne({ _id: printId, deletedAt: null, isActive: true }).lean();

    if (!print) {
      throw new AppError(
        'La impresión asociada no existe, está eliminada o desactivada',
        409,
        'DEPENDENCY_UNAVAILABLE'
      );
    }

    const category = await Category.findOne({
      _id: print.categoryId,
      deletedAt: null,
      isActive: true
    }).select('_id').lean();

    if (!category) {
      throw new AppError(
        'La categoría de la impresión asociada no existe, está eliminada o desactivada',
        409,
        'DEPENDENCY_UNAVAILABLE'
      );
    }

    return print;
  }

  async ensureMaterialExists(materialId) {
    const material = await Material.findOne({ _id: materialId, deletedAt: null, isActive: true }).lean();

    if (!material) {
      throw new AppError(
        'El material asignado no existe, está eliminado o desactivado',
        409,
        'DEPENDENCY_UNAVAILABLE'
      );
    }

    return material;
  }
}

module.exports = new PrintVariantService();
