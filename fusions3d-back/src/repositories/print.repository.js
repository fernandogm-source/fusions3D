const Print = require('../models/print.model');
const Image = require('../models/image.model');
require('../models/category.model');
const { withTransaction } = require('../utils/transaction.util');

const POPULATE = [
  { path: 'categoryId', select: 'name slug deletedAt isActive' },
  {
    path: 'images',
    select: 'imageUrl altText position isCover status',
    match: { entityType: 'Print', status: 'published', isActive: true },
    options: { sort: { position: 1 } }
  }
];

class PrintRepository {
  async findAll() {
    return Print.find({ deletedAt: null }).sort({ name: 1 }).populate(POPULATE).lean();
  }

  async findSoftDeleted() {
    return Print.find({ deletedAt: { $ne: null } }).sort({ name: 1 }).populate(POPULATE).lean();
  }

  async countPage(filter) {
    return Print.countDocuments(filter);
  }

  async findPage(filter, { skip, limit, sort = { name: 1, _id: 1 } }) {
    return Print.find(filter).sort(sort).skip(skip).limit(limit).populate(POPULATE).lean();
  }

  async findById(id) {
    return Print.findOne({ _id: id, deletedAt: null }).populate(POPULATE).lean();
  }

  async findByIdWithDeleted(id) {
    return Print.findOne({ _id: id }).lean();
  }

  async findBySlug(slug) {
    return Print.findOne({ slug, deletedAt: null }).populate(POPULATE).lean();
  }

  async create(data) {
    return Print.create(data);
  }

  /**
   * Sustituye las imágenes de la impresión en una transacción. Acepta URLs sueltas (formato antiguo)
   * u objetos `{ imageUrl, altText, isCover }`. El orden del array es la posición; si ninguna se
   * marca como portada, lo es la primera. Las URLs repetidas se ignoran.
   */
  async replaceImages(id, images, defaultAltText) {
    const seen = new Set();
    const normalized = [];
    for (const image of images) {
      const entry = typeof image === 'string' ? { imageUrl: image } : image;
      const imageUrl = entry.imageUrl.trim();
      if (seen.has(imageUrl)) continue;
      seen.add(imageUrl);
      normalized.push({ imageUrl, altText: entry.altText?.trim() || defaultAltText, isCover: entry.isCover === true });
    }

    const coverIndex = Math.max(0, normalized.findIndex((image) => image.isCover));

    await withTransaction(async (session) => {
      await Image.deleteMany({ entityType: 'Print', entityId: id }, { session });
      if (normalized.length === 0) return;

      await Image.insertMany(normalized.map((image, position) => ({
        entityType: 'Print',
        entityId: id,
        imageUrl: image.imageUrl,
        altText: image.altText,
        position,
        isCover: position === coverIndex,
        status: 'published',
        isActive: true
      })), { session });
    });
  }

  async updateById(id, data) {
    return Print.findOneAndUpdate(
      { _id: id, deletedAt: null },
      data,
      { new: true, runValidators: true }
    ).populate(POPULATE).lean();
  }

  async softDelete(id) {
    return Print.findOneAndUpdate(
      { _id: id, deletedAt: null },
      { deletedAt: new Date(), updatedAt: new Date(), isActive: false },
      { new: true, runValidators: true }
    ).lean();
  }

  async setActiveById(id, isActive) {
    const update = { isActive, updatedAt: new Date() };

    return Print.findOneAndUpdate(
      { _id: id },
      update,
      { new: true, runValidators: true }
    ).populate(POPULATE).lean();
  }

  async findByActive(isActive) {
    return Print.find({ isActive, deletedAt: null }).sort({ name: 1 }).populate(POPULATE).lean();
  }

  async restoreById(id) {
    return Print.findOneAndUpdate(
      { _id: id, deletedAt: { $ne: null } },
      { deletedAt: null, updatedAt: new Date() },
      { new: true, runValidators: true }
    ).lean();
  }
}

module.exports = new PrintRepository();
