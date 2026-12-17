import mongoose from 'mongoose';
import { app } from './app.js';
import { connectMongo, migrateLocalStoreToMongo } from './db.js';
import { MONGO_MODELS } from './models.js';
import { ensureSeedData } from './seed.js';

const PORT = Number(process.env.PORT || 3000);
mongoose.set('bufferCommands', false);

async function start() {
  const connected = await connectMongo();
  if (connected) await migrateLocalStoreToMongo(MONGO_MODELS);
  await ensureSeedData();
  app.listen(PORT, '0.0.0.0', () => console.log(`GGI running on http://0.0.0.0:${PORT}`));
}

start();
