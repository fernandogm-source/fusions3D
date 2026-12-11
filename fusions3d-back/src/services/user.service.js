const { hashPassword } = require('../utils/password.util');
const repository = require('../repositories/user.repository');
const profileRepository = require('../repositories/profile.repository');
const roleRepository = require('../repositories/role.repository');
const refreshTokenRepository = require('../repositories/refresh-token.repository');
const { AppError } = require('../utils/app.error');
const { ADMIN_ROLE_NAME } = require('../utils/role.util');
const { buildSort, buildViewFilter, toPage, toSkipLimit } = require('../utils/pagination.util');
const audit = require('./audit.service');
const { runBulk } = require('./bulk.service');

const DEFAULT_ROLE_NAME = 'USER';
const ENTITY = 'User';

class UserService {
  async getAll(search) {
    return repository.findAll(search);
  }

  async getSoftDeleted() {
    return repository.findSoftDeleted();
  }

  /** Listado paginado del panel. La búsqueda cubre email, nombre de usuario y nombre del perfil. */
  async getPage({ search, view, page, limit, sort, dir, roleId, isActive }) {
    const filter = buildViewFilter(view);
    if (roleId) filter.role = roleId;
    if (isActive !== undefined) filter.isActive = isActive;
    if (search) filter.$or = await repository.buildSearchConditions(search);

    const [items, total] = await Promise.all([
      repository.findPage(filter, { ...toSkipLimit(page, limit), sort: buildSort(sort, dir) }),
      repository.countPage(filter)
    ]);

    return toPage(items, total, page, limit);
  }

  async getById(id) {
    const user = await repository.findById(id);

    if (!user) {
      throw new AppError('Usuario no encontrado', 404, 'USER_NOT_FOUND');
    }

    return user;
  }

  async create(data) {
    const { password, role, ...userData } = data;
    await this.assertEmailAvailable(userData.email);
    await this.assertUsernameAvailable(userData.username);
    const assignedRole = await this.resolveAssignableRole(role);
    const passwordHash = await hashPassword(password);
    const user = await repository.create({ ...userData, role: assignedRole._id, passwordHash });

    try {
      await profileRepository.ensureForUser(user._id, user.email.split('@')[0]);
    } catch (error) {
      await repository.deleteById(user._id);
      throw error;
    }

    const created = this.withoutPassword(user);
    await audit.record({ action: 'create', entity: ENTITY, entityId: user._id, after: created });
    return created;
  }

  async update(id, body, requesterId) {
    const cleanData = { ...body };
    delete cleanData._id;
    delete cleanData.createdAt;
    delete cleanData.deletedAt;

    if (cleanData.role !== undefined) {
      await this.ensureRoleChangeAllowed(id, cleanData.role, requesterId);
    }

    if (cleanData.email !== undefined) {
      await this.assertEmailAvailable(cleanData.email, id);
    }

    if (cleanData.username !== undefined) {
      await this.assertUsernameAvailable(cleanData.username, id);
    }

    const passwordChanged = Boolean(cleanData.password);
    if (passwordChanged) {
      cleanData.passwordHash = await hashPassword(cleanData.password);
      delete cleanData.password;
    }

    cleanData.updatedAt = new Date();

    const previous = await repository.findById(id);
    const user = await repository.updateById(id, cleanData);

    if (!user) {
      throw new AppError('Usuario no encontrado', 404, 'USER_NOT_FOUND');
    }

    // Una contraseña nueva invalida las sesiones abiertas con la anterior.
    if (passwordChanged) {
      await refreshTokenRepository.revokeAllForUser(id);
    }

    const roleChanged = previous && String(previous.role) !== String(user.role);
    await audit.record({
      action: roleChanged ? 'role_change' : 'update',
      entity: ENTITY,
      entityId: id,
      // La contraseña nunca se guarda: solo se indica que ha cambiado.
      before: passwordChanged ? { ...previous, passwordUpdated: false } : previous,
      after: passwordChanged ? { ...user, passwordUpdated: true } : user
    });

    return user;
  }

  async updateRole(id, role, requesterId) {
    await this.ensureRoleChangeAllowed(id, role, requesterId);

    const previous = await repository.findById(id);
    const user = await repository.updateById(id, { role, updatedAt: new Date() });
    if (!user) {
      throw new AppError('Usuario no encontrado', 404, 'USER_NOT_FOUND');
    }

    await audit.record({
      action: 'role_change',
      entity: ENTITY,
      entityId: id,
      before: { role: previous?.role ?? null },
      after: { role: user.role },
      entityLabel: user.email
    });
    return user;
  }

  async setActive(id, requesterId) {
    const user = await this.findWithDeletedOrFail(id);
    return this.applyActive(user, !user.isActive, requesterId);
  }

  /** Activa o desactiva sin alternar: si ya está en ese estado no hace nada (acciones en bloque). */
  async setActiveTo(id, active, requesterId) {
    const user = await this.findWithDeletedOrFail(id);
    if (user.isActive === active) return user;
    return this.applyActive(user, active, requesterId);
  }

  async applyActive(user, newActive, requesterId) {
    const id = user._id;

    if (user.deletedAt) {
      throw new AppError('No se puede activar un usuario eliminado', 400, 'USER_DELETED');
    }

    if (!newActive) {
      this.assertNotSelf(id, requesterId);
      await this.ensureAnotherActiveAdmin(user);
    }

    const updated = await repository.setActiveById(id, newActive);

    if (!newActive) {
      await refreshTokenRepository.revokeAllForUser(id);
    }

    await audit.record({
      action: newActive ? 'activate' : 'deactivate',
      entity: ENTITY,
      entityId: id,
      before: { isActive: user.isActive },
      after: { isActive: newActive },
      entityLabel: user.email
    });

    return updated;
  }

  /**
   * Cierra todas las sesiones del usuario: revoca sus refresh tokens y marca la fecha para que
   * `_auth` rechace también los access tokens emitidos antes (efecto inmediato).
   */
  async revokeSessions(id) {
    const user = await repository.findById(id);

    if (!user) {
      throw new AppError('Usuario no encontrado', 404, 'USER_NOT_FOUND');
    }

    const revokedAt = new Date();
    await repository.updateById(id, { sessionsRevokedAt: revokedAt });
    await refreshTokenRepository.revokeAllForUser(id);
    await audit.record({
      action: 'revoke_sessions',
      entity: ENTITY,
      entityId: id,
      after: { sessionsRevokedAt: revokedAt },
      entityLabel: user.email
    });

    return { message: 'Se han cerrado todas las sesiones del usuario', revokedAt };
  }

  async bulk(body, requesterId) {
    return runBulk(this, body, requesterId);
  }

  async findWithDeletedOrFail(id) {
    const user = await repository.findByIdWithDeleted(id);

    if (!user) {
      throw new AppError('Usuario no encontrado', 404, 'USER_NOT_FOUND');
    }

    return user;
  }

  async softDelete(id, requesterId) {
    const existing = await repository.findById(id);

    if (!existing) {
      throw new AppError('Usuario no encontrado', 404, 'USER_NOT_FOUND');
    }

    if (existing.deletedAt) {
      throw new AppError('El usuario ya está eliminado', 409, 'ALREADY_DELETED');
    }

    this.assertNotSelf(id, requesterId);
    await this.ensureAnotherActiveAdmin(existing);

    const user = await repository.softDelete(id);
    await refreshTokenRepository.revokeAllForUser(id);
    await audit.record({ action: 'soft_delete', entity: ENTITY, entityId: id, entityLabel: existing.email });

    return { message: 'Usuario eliminado correctamente', data: user };
  }

  async getActive() {
    return repository.findByActive(true);
  }

  async getInactive() {
    return repository.findByActive(false);
  }

  async restore(id) {
    const user = await repository.findByIdWithDeleted(id);

    if (!user) {
      throw new AppError('Usuario no encontrado', 404, 'USER_NOT_FOUND');
    }

    if (!user.deletedAt) {
      throw new AppError('El usuario no está eliminado', 400, 'NOT_DELETED');
    }

    const restored = await repository.restoreById(id);
    await audit.record({ action: 'restore', entity: ENTITY, entityId: id, entityLabel: user.email });

    return { message: 'Usuario restaurado correctamente', data: restored };
  }

  async assertEmailAvailable(email, excludeId) {
    if (await repository.existsByEmail(email, excludeId)) {
      throw new AppError('Ya existe un usuario con ese email', 409, 'EMAIL_ALREADY_EXISTS');
    }
  }

  async assertUsernameAvailable(username, excludeId) {
    if (await repository.existsByUsername(username, excludeId)) {
      throw new AppError('Ya existe un usuario con ese nombre de usuario', 409, 'USERNAME_ALREADY_EXISTS');
    }
  }

  assertNotSelf(targetId, requesterId) {
    if (String(targetId) === String(requesterId)) {
      throw new AppError(
        'No puedes realizar esta operación sobre tu propia cuenta',
        403,
        'SELF_MODIFICATION_FORBIDDEN'
      );
    }
  }

  async ensureAnotherActiveAdmin(user) {
    if (!user.isActive || user.deletedAt || !(await this.isAdminRole(user.role))) {
      return;
    }

    const activeAdmins = await repository.countActiveAdmins();
    if (activeAdmins <= 1) {
      throw new AppError('Debe existir al menos un administrador activo', 409, 'LAST_ADMIN');
    }
  }

  async ensureRoleChangeAllowed(id, roleId, requesterId) {
    const user = await repository.findById(id);

    if (!user) {
      throw new AppError('Usuario no encontrado', 404, 'USER_NOT_FOUND');
    }

    const role = await this.resolveAssignableRole(roleId);

    if (role.name === ADMIN_ROLE_NAME) {
      return;
    }

    this.assertNotSelf(id, requesterId);
    await this.ensureAnotherActiveAdmin(user);
  }

  async resolveAssignableRole(roleId) {
    const id = roleId ?? (await roleRepository.findByName(DEFAULT_ROLE_NAME))?._id;
    const role = id ? await roleRepository.findAssignableById(id) : null;

    if (!role) {
      throw new AppError(
        'El rol asignado no existe o está desactivado',
        409,
        'DEPENDENCY_UNAVAILABLE'
      );
    }

    return role;
  }

  async isAdminRole(roleId) {
    const role = await roleRepository.findAssignableById(roleId);
    return role?.name === ADMIN_ROLE_NAME;
  }

  withoutPassword(user) {
    if (!user) {
      return user;
    }

    const obj = typeof user.toObject === 'function' ? user.toObject() : user;
    const { password, passwordHash, ...rest } = obj;
    return rest;
  }
}

module.exports = new UserService();
