const repository = require('../repositories/role.repository');
const User = require('../models/user.model');
const { AppError } = require('../utils/app.error');
const { ADMIN_ROLE_NAME } = require('../utils/role.util');
const { buildSort, buildViewFilter, searchRegex, toPage, toSkipLimit } = require('../utils/pagination.util');
const dependencyRestriction = require('./dependency-restriction.service');
const audit = require('./audit.service');
const { runBulk } = require('./bulk.service');

const ENTITY = 'Role';

function assertNotAdminRole(role, action) {
  if (role.name === ADMIN_ROLE_NAME) {
    throw new AppError(`No se puede ${action} el rol ${ADMIN_ROLE_NAME}`, 409, 'ADMIN_ROLE_PROTECTED');
  }
}

class RoleService {
  async getAll() {
    return repository.findAll();
  }

  async getSoftDeleted() {
    return repository.findSoftDeleted();
  }

  /** Listado paginado; cada rol incluye cuántos usuarios no eliminados lo tienen. */
  async getPage({ search, view, page, limit, sort, dir, isActive }) {
    const filter = buildViewFilter(view);
    if (search) filter.name = searchRegex(search);
    if (isActive !== undefined) filter.isActive = isActive;

    const [items, total] = await Promise.all([
      repository.findPage(filter, { ...toSkipLimit(page, limit), sort: buildSort(sort, dir) }),
      repository.countPage(filter)
    ]);

    const counts = await User.aggregate([
      { $match: { role: { $in: items.map((role) => role._id) }, deletedAt: null } },
      { $group: { _id: '$role', count: { $sum: 1 } } }
    ]);
    const countByRole = new Map(counts.map((entry) => [String(entry._id), entry.count]));

    return toPage(
      items.map((role) => ({ ...role, usersCount: countByRole.get(String(role._id)) ?? 0 })),
      total,
      page,
      limit
    );
  }

  async getById(id) {
    const role = await repository.findById(id);

    if (!role) {
      throw new AppError('Rol no encontrado', 404, 'ROLE_NOT_FOUND');
    }

    return role;
  }

  async create(data) {
    const role = await repository.create(data);
    await audit.record({ action: 'create', entity: ENTITY, entityId: role._id, after: role.toObject() });
    return role;
  }

  async update(id, body) {
    const cleanData = { ...body };
    delete cleanData._id;
    delete cleanData.deletedAt;

    const existing = await repository.findById(id);

    if (!existing) {
      throw new AppError('Rol no encontrado', 404, 'ROLE_NOT_FOUND');
    }

    if (cleanData.name !== undefined && cleanData.name !== existing.name) {
      assertNotAdminRole(existing, 'renombrar');
    }

    const role = await repository.updateById(id, cleanData);
    await audit.record({ action: 'update', entity: ENTITY, entityId: id, before: existing, after: role });

    return role;
  }

  async setActive(id) {
    const role = await this.findWithDeletedOrFail(id);
    return this.applyActive(role, !role.isActive);
  }

  /** Activa o desactiva sin alternar: si ya está en ese estado no hace nada (acciones en bloque). */
  async setActiveTo(id, active) {
    const role = await this.findWithDeletedOrFail(id);
    if (role.isActive === active) return role;
    return this.applyActive(role, active);
  }

  async applyActive(role, newActive) {
    if (role.deletedAt) {
      throw new AppError('No se puede activar un rol eliminado', 400, 'ROLE_DELETED');
    }

    if (!newActive) {
      assertNotAdminRole(role, 'desactivar');
      await dependencyRestriction.assertRoleHasNoUsers(role._id);
    }

    const updated = await repository.setActiveById(role._id, newActive);
    await audit.record({
      action: newActive ? 'activate' : 'deactivate',
      entity: ENTITY,
      entityId: role._id,
      before: { isActive: role.isActive },
      after: { isActive: newActive },
      entityLabel: role.name
    });
    return updated;
  }

  async softDelete(id) {
    const existing = await repository.findById(id);

    if (!existing) {
      throw new AppError('Rol no encontrado', 404, 'ROLE_NOT_FOUND');
    }

    if (existing.deletedAt) {
      throw new AppError('El rol ya está eliminado', 409, 'ALREADY_DELETED');
    }

    assertNotAdminRole(existing, 'eliminar');
    await dependencyRestriction.assertRoleHasNoUsers(id);
    const role = await repository.softDelete(id);
    await audit.record({ action: 'soft_delete', entity: ENTITY, entityId: id, entityLabel: existing.name });

    return { message: 'Rol eliminado correctamente', data: role };
  }

  async getActive() {
    return repository.findByActive(true);
  }

  async getInactive() {
    return repository.findByActive(false);
  }

  async restore(id) {
    const role = await this.findWithDeletedOrFail(id);

    if (!role.deletedAt) {
      throw new AppError('El rol no está eliminado', 400, 'NOT_DELETED');
    }

    const restored = await repository.restoreById(id);
    await audit.record({ action: 'restore', entity: ENTITY, entityId: id, entityLabel: role.name });

    return { message: 'Rol restaurado correctamente', data: restored };
  }

  async bulk(body, requesterId) {
    return runBulk(this, body, requesterId);
  }

  async findWithDeletedOrFail(id) {
    const role = await repository.findByIdWithDeleted(id);

    if (!role) {
      throw new AppError('Rol no encontrado', 404, 'ROLE_NOT_FOUND');
    }

    return role;
  }
}

module.exports = new RoleService();
