import mongoose from 'mongoose';
import { app } from './app.js';
import { connectMongo, migrateLocalStoreToMongo } from './db.js';
import { MONGO_MODELS } from './models.js';
import { ensureSeedData } from './seed.js';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
mongoose.set('bufferCommands', false);

async function start() {
  if (isProduction) {
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.trim().length < 32) {
      console.error('FATAL: JWT_SECRET must be set to a random string of at least 32 characters in production.');
      process.exit(1);
    }
    const hasMongoEnv = Boolean(
      process.env.MONGODB_URI || process.env.MONGO_URI || process.env.MONGODB_URL || process.env.MONGO_URL
    );
    if (!hasMongoEnv) {
      console.error('FATAL: MONGODB_URI must be configured in production. Refusing to start with ephemeral local storage.');
      process.exit(1);
    }
  }

  const connected = await connectMongo();
  if (isProduction && !connected) {
    console.error('FATAL: Unable to connect to MongoDB Atlas in production. Refusing to fall back to local storage.');
    process.exit(1);
  }
  if (connected) await migrateLocalStoreToMongo(MONGO_MODELS);
  await ensureSeedData();

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`GGI API running on http://0.0.0.0:${PORT} (env=${process.env.NODE_ENV || 'development'}, mongo=${connected ? 'connected' : 'local-fallback'})`);
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}; shutting down gracefully...`);
    const forceTimer = setTimeout(() => {
      console.error('Forced shutdown after timeout.');
      process.exit(1);
    }, 10_000);
    forceTimer.unref();

    server.close(async () => {
      try {
        if (mongoose.connection.readyState !== 0) {
          await mongoose.disconnect();
        }
        process.exit(0);
      } catch (err) {
        console.error('Error during MongoDB disconnect:', (err as Error).message);
        process.exit(1);
      }
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start().catch((err) => {
  console.error('FATAL startup error:', (err as Error).message);
  process.exit(1);
});
