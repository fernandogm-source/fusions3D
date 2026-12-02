require('dotenv').config();

const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

const MODELS_DIR = path.join(__dirname, '..', 'src', 'models');

const signature = (key, unique) => `${JSON.stringify(Object.entries(key))}${unique ? ' [UNIQUE]' : ''}`;

function loadModels() {
  for (const file of fs.readdirSync(MODELS_DIR)) {
    require(path.join(MODELS_DIR, file));
  }
  return mongoose.modelNames().map((name) => mongoose.model(name));
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI no está definida');
  }

  await mongoose.connect(uri);

  let problems = 0;
  try {
    const models = loadModels();
    const db = mongoose.connection.db;
    const existingCollections = new Set((await db.listCollections().toArray()).map((item) => item.name));
    const declaredCollections = new Set(models.map((model) => model.collection.name));

    for (const model of models) {
      const collection = model.collection.name;
      const declared = new Map(
        model.schema.indexes().map(([key, options]) => [signature(key, options?.unique), key])
      );

      if (!existingCollections.has(collection)) {
        console.log(`[${model.modelName}] la colección ${collection} todavía no existe (se creará al escribir).`);
        continue;
      }

      const actualIndexes = (await db.collection(collection).indexes()).filter((index) => index.name !== '_id_');
      const actual = new Map(actualIndexes.map((index) => [signature(index.key, index.unique), index.name]));

      for (const [sig, key] of declared) {
        if (!actual.has(sig)) {
          problems++;
          console.log(`[${model.modelName}] FALTA en la base: ${sig} (${JSON.stringify(key)})`);
        }
      }

      for (const [sig, name] of actual) {
        if (!declared.has(sig)) {
          problems++;
          console.log(`[${model.modelName}] SOBRA en la base: índice ${name} ${sig}`);
        }
      }
    }

    for (const collection of existingCollections) {
      if (collection.startsWith('system.')) continue;
      if (!declaredCollections.has(collection)) {
        console.log(`Colección sin modelo asociado: ${collection} (revisar si es obsoleta)`);
      }
    }

    console.log(problems === 0 ? 'Índices correctos: la base coincide con los modelos.' : `Incidencias encontradas: ${problems}`);
  } finally {
    await mongoose.disconnect();
  }

  process.exitCode = problems === 0 ? 0 : 1;
}

main().catch(async (error) => {
  console.error('No se pudo completar la auditoría:', error.message);
  await mongoose.disconnect();
  process.exitCode = 1;
});
