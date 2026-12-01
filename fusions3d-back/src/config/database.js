const mongoose = require('mongoose');
const Profile = require('../models/profile.model');
const RevokedToken = require('../models/revoked-token.model');
const RefreshToken = require('../models/refresh-token.model');
const VariantLike = require('../models/variant-like.model');
const IdempotencyKey = require('../models/idempotency-key.model');

async function connectDB() {
  const uri = process.env.MONGODB_URI;

  if (!uri) {
    throw new Error('MONGODB_URI no está definida');
  }

  mongoose.set('strictQuery', true);
  await mongoose.connect(uri);
  await Profile.createIndexes();
  await RevokedToken.createIndexes();
  await RefreshToken.createIndexes();
  await VariantLike.createIndexes();
  await IdempotencyKey.createIndexes();
  console.log('MongoDB conectado');
}

module.exports = { connectDB };
