const repository = require('../repositories/material.repository');
const Material = require('../models/material.model');
const { AppError } = require('../utils/app.error');
const { generateSlug } = require('../utils/slug.util');
const { buildSort, buildViewFilter, searchRegex, toPage, toSkipLimit } = require('../utils/pagination.util');
const dependencyRestriction = require('./dependency-restriction.service');
const identifiers = require('./variant-identifiers.service');
const audit = require('./audit.service');
const { runBulk } = require('./bulk.service');

const ENTITY = 'Material';

class MaterialService {
  async getAll() {
    return repository.findAll();
  }

  async getSoftDeleted() {
    return repository.findSoftDeleted();
  }

  async getPage({ search, view, page, limit, sort, dir, isActive }) {
    const filter = buildViewFilter(view);
    if (search) filter.name = searchRegex(search);
    if (isActive !== undefined) filter.isActive = isActive;

    const [items, total] = await Promise.all([
      repository.findPage(filter, { ...toSkipLimit(page, limit), sort: buildSort(sort, dir) }),
      repository.countPage(filter)
    ]);

    return toPage(items, total, page, limit);
  }

  async getById(id) {
    const material = await repository.findById(id);

    if (!material) {
      throw new AppError('Material no encontrado', 404, 'MATERIAL_NOT_FOUND');
    }

    return material;
  }

  async create(data) {
    const slug = await generateSlug(data.name, Material);
    const material = await repository.create({ ...data, slug });
    await audit.record({ action: 'create', entity: ENTITY, entityId: material._id, after: material.toObject() });
    return material;
  }

  async update(id, body) {
    const cleanData = { ...body };
    delete cleanData._id;
    delete cleanData.deletedAt;
    delete cleanData.slug;

    const previous = await repository.findByIdWithDeleted(id);

    if (cleanData.name !== undefined) {
      if (previous && previous.name !== cleanData.name) {
        cleanData.slug = await generateSlug(cleanData.name, Material);
      }
    }

    const material = await repository.updateById(id, cleanData);

    if (!material) {
      throw new AppError('Material no encontrado', 404, 'MATERIAL_NOT_FOUND');
    }

    if (previous && (material.name !== previous.name || material.slug !== previous.slug)) {
      await identifiers.refreshForMaterial(id);
    }

    await audit.record({ action: 'update', entity: ENTITY, entityId: id, before: previous, after: material });
    return material;
  }

  async setActive(id) {
    const material = await this.findWithDeletedOrFail(id);
    return this.applyActive(material, !material.isActive);
  }

  /** Activa o desactiva sin alternar: si ya está en ese estado no hace nada (acciones en bloque). */
  async setActiveTo(id, active) {
    const material = await this.findWithDeletedOrFail(id);
    if (material.isActive === active) return material;
    return this.applyActive(material, active);
  }

  async applyActive(material, newActive) {
    if (material.deletedAt) {
      throw new AppError('No se puede activar un material eliminado', 400, 'MATERIAL_DELETED');
    }

    if (!newActive) {
      await dependencyRestriction.assertMaterialHasNoVariants(material._id);
    }

    const updated = await repository.setActiveById(material._id, newActive);
    await audit.record({
      action: newActive ? 'activate' : 'deactivate',
      entity: ENTITY,
      entityId: material._id,
      before: { isActive: material.isActive },
      after: { isActive: newActive },
      entityLabel: material.name
    });
    return updated;
  }

  async softDelete(id) {
    const existing = await repository.findById(id);

    if (!existing) {
      throw new AppError('Material no encontrado', 404, 'MATERIAL_NOT_FOUND');
    }

    if (existing.deletedAt) {
      throw new AppError('El material ya está eliminado', 409, 'ALREADY_DELETED');
    }

    await dependencyRestriction.assertMaterialHasNoVariants(id);
    const material = await repository.softDelete(id);
    await audit.record({ action: 'soft_delete', entity: ENTITY, entityId: id, entityLabel: existing.name });

    return { message: 'Material eliminado correctamente', data: material };
  }

  async getActive() {
    return repository.findByActive(true);
  }

  async getInactive() {
    return repository.findByActive(false);
  }

  async restore(id) {
    const material = await this.findWithDeletedOrFail(id);

    if (!material.deletedAt) {
      throw new AppError('El material no está eliminado', 400, 'NOT_DELETED');
    }

    const restored = await repository.restoreById(id);
    await audit.record({ action: 'restore', entity: ENTITY, entityId: id, entityLabel: material.name });

    return { message: 'Material restaurado correctamente', data: restored };
  }

  async bulk(body, requesterId) {
    return runBulk(this, body, requesterId);
  }

  async findWithDeletedOrFail(id) {
    const material = await repository.findByIdWithDeleted(id);

    if (!material) {
      throw new AppError('Material no encontrado', 404, 'MATERIAL_NOT_FOUND');
    }

    return material;
  }
}

module.exports = new MaterialService();
