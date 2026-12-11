const User = require('../models/user.model');
const Role = require('../models/role.model');
const Profile = require('../models/profile.model');
const { ADMIN_ROLE_NAME } = require('../utils/role.util');

const SEARCH_LIMIT = 50;
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

class UserRepository {
  async findAll(search) {
    if (!search) {
      return User.find({ deletedAt: null }).select('-password -passwordHash').sort({ email: 1 }).lean();
    }

    const pattern = new RegExp(escapeRegex(search), 'i');
    const userIdsByName = await Profile.find({ name: pattern }).distinct('userId');

    return User.find({
      deletedAt: null,
      $or: [{ email: pattern }, { username: pattern }, { _id: { $in: userIdsByName } }]
    })
      .select('-password -passwordHash')
      .sort({ email: 1 })
      .limit(SEARCH_LIMIT)
      .lean();
  }

  /** Condiciones `$or` de búsqueda: email, nombre de usuario o nombre del perfil. */
  async buildSearchConditions(search) {
    const pattern = new RegExp(escapeRegex(search), 'i');
    const userIdsByName = await Profile.find({ name: pattern }).limit(500).distinct('userId');
    return [{ email: pattern }, { username: pattern }, { _id: { $in: userIdsByName } }];
  }

  async countPage(filter) {
    return User.countDocuments(filter);
  }

  async findPage(filter, { skip, limit, sort }) {
    return User.find(filter)
      .select('-password -passwordHash')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate({ path: 'role', select: 'name' })
      .lean()
      .then((users) => users.map((user) => ({
        ...user,
        role: user.role?._id ? String(user.role._id) : user.role,
        roleName: user.role?.name ?? null
      })));
  }

  async findSoftDeleted() {
    return User.find({ deletedAt: { $ne: null } }).select('-password -passwordHash').sort({ email: 1 }).lean();
  }

  async findById(id) {
    return User.findOne({ _id: id, deletedAt: null }).select('-password -passwordHash').lean();
  }

  async findByIdWithDeleted(id) {
    return User.findOne({ _id: id }).select('-password -passwordHash').lean();
  }

  async findByEmail(email) {
    return User.findOne({ email: email.toLowerCase(), deletedAt: null }).select('-password -passwordHash').lean();
  }

  async existsByEmail(email, excludeId) {
    const filter = { email: email.toLowerCase() };
    if (excludeId) {
      filter._id = { $ne: excludeId };
    }
    return User.exists(filter);
  }

  async existsByUsername(username, excludeId) {
    const filter = { username: username.toLowerCase() };
    if (excludeId) {
      filter._id = { $ne: excludeId };
    }
    return User.exists(filter);
  }

  async create(data) {
    return User.create(data);
  }

  async deleteById(id) {
    return User.deleteOne({ _id: id });
  }

  async updateById(id, data) {
    return User.findOneAndUpdate(
      { _id: id, deletedAt: null },
      data,
      { new: true, runValidators: true }
    ).select('-password -passwordHash').lean();
  }

  async softDelete(id) {
    return User.findOneAndUpdate(
      { _id: id, deletedAt: null },
      { deletedAt: new Date(), updatedAt: new Date(), isActive: false },
      { new: true, runValidators: true }
    ).select('-password -passwordHash').lean();
  }

  async setActiveById(id, isActive) {
    return User.findOneAndUpdate(
      { _id: id },
      { isActive, updatedAt: new Date() },
      { new: true, runValidators: true }
    ).select('-password -passwordHash').lean();
  }

  async findByActive(isActive) {
    return User.find({ isActive, deletedAt: null }).select('-password -passwordHash').sort({ email: 1 }).lean();
  }

  async countActiveAdmins() {
    const adminRoleIds = await Role.find({ name: ADMIN_ROLE_NAME, isActive: true, deletedAt: null }).distinct('_id');
    return User.countDocuments({ role: { $in: adminRoleIds }, isActive: true, deletedAt: null });
  }

  async restoreById(id) {
    return User.findOneAndUpdate(
      { _id: id, deletedAt: { $ne: null } },
      { deletedAt: null, updatedAt: new Date() },
      { new: true, runValidators: true }
    ).select('-password -passwordHash').lean();
  }
}

module.exports = new UserRepository();
