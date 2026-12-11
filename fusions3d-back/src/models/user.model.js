const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true
    },
    username: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true
    },
    passwordHash: {
      type: String,
      required: true,
      select: false
    },
    role: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Role',
      required: true,
      index: true
    },
    isActive: {
      type: Boolean,
      default: true
    },
    deletedAt: {
      type: Date,
      default: null
    },
    // Los access tokens emitidos antes de esta fecha dejan de ser válidos ("cerrar todas las sesiones").
    sessionsRevokedAt: {
      type: Date,
      default: null
    }
  },
  {
    collection: 'users',
    versionKey: false,
    timestamps: true
  }
);

module.exports = mongoose.model('User', userSchema);
