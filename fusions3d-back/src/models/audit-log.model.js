const mongoose = require('mongoose');

const AUDIT_ACTIONS = [
  'create',
  'update',
  'soft_delete',
  'restore',
  'activate',
  'deactivate',
  'role_change',
  'delete',
  'order_fulfillment',
  'order_cancel',
  'order_notes',
  'revoke_sessions'
];

const AUDIT_ENTITIES = ['Print', 'Category', 'Material', 'PrintVariant', 'Role', 'User', 'Review', 'Order', 'Coupon'];

const auditLogSchema = new mongoose.Schema(
  {
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    // Copia del email: el log sigue siendo legible aunque el usuario cambie o se borre.
    actorEmail: {
      type: String,
      default: null
    },
    action: {
      type: String,
      enum: AUDIT_ACTIONS,
      required: true
    },
    entity: {
      type: String,
      enum: AUDIT_ENTITIES,
      required: true
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true
    },
    entityLabel: {
      type: String,
      default: null
    },
    changes: {
      before: { type: mongoose.Schema.Types.Mixed, default: null },
      after: { type: mongoose.Schema.Types.Mixed, default: null }
    },
    // Agrupa las entradas generadas por una misma acción en bloque.
    bulk: {
      type: Boolean,
      default: false
    },
    ip: {
      type: String,
      default: null
    },
    userAgent: {
      type: String,
      default: null
    }
  },
  {
    collection: 'audit_logs',
    versionKey: false,
    timestamps: { createdAt: true, updatedAt: false }
  }
);

auditLogSchema.index({ createdAt: -1, _id: -1 });
auditLogSchema.index({ entity: 1, entityId: 1, createdAt: -1 });
auditLogSchema.index({ actorId: 1, createdAt: -1 });

module.exports = mongoose.model('AuditLog', auditLogSchema);
module.exports.AUDIT_ACTIONS = AUDIT_ACTIONS;
module.exports.AUDIT_ENTITIES = AUDIT_ENTITIES;
