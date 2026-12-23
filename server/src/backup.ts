import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { connectMongo, getLocalStorePath, isLiveMongo } from './db.js';
import { MONGO_MODELS } from './models.js';

/**
 * Safe database backup & verification utility for Global Graduate Institute (GGI).
 *
 * Usage:
 *   npx tsx src/backup.ts export [output-path.json]
 *   npx tsx src/backup.ts inspect <backup-file.json>
 *   npx tsx src/backup.ts restore <backup-file.json> --confirm-merge
 *
 * Restore is strictly non-destructive (upserts missing records by _id without
 * dropping collections or overwriting existing administrator accounts).
 */
async function exportBackup(outPath?: string) {
  const connected = await connectMongo();
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.resolve(import.meta.dirname, '../backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const target = outPath ? path.resolve(outPath) : path.join(backupDir, `ggi-backup-${timestamp}.json`);

  const payload: Record<string, any> = {
    meta: {
      service: 'Global Graduate Institute (GGI)',
      exportedAt: new Date().toISOString(),
      source: connected && isLiveMongo() ? 'mongodb' : 'local-json-store',
    },
    collections: {},
  };

  if (connected && isLiveMongo()) {
    for (const [name, rawModel] of Object.entries(MONGO_MODELS)) {
      const model: any = rawModel;
      payload.collections[name] = await model.find().lean();
    }
    await mongoose.disconnect();
  } else {
    const storePath = getLocalStorePath();
    if (!fs.existsSync(storePath)) {
      console.error(`No local store found at ${storePath}`);
      process.exit(1);
    }
    payload.collections = JSON.parse(fs.readFileSync(storePath, 'utf8'));
  }

  fs.writeFileSync(target, JSON.stringify(payload, null, 2), { mode: 0o600 });
  const counts = Object.entries(payload.collections as Record<string, any[]>)
    .map(([k, v]) => `${k}=${Array.isArray(v) ? v.length : 0}`)
    .join(', ');
  console.log(`Backup written to ${target}`);
  console.log(`Counts: ${counts}`);
}

function inspectBackup(filePath: string) {
  const raw = JSON.parse(fs.readFileSync(path.resolve(filePath), 'utf8'));
  console.log('Backup metadata:', raw.meta || 'legacy');
  const collections = raw.collections || raw;
  for (const [name, docs] of Object.entries(collections)) {
    console.log(`  ${name}: ${Array.isArray(docs) ? docs.length : 0} documents`);
  }
}

async function restoreMerge(filePath: string) {
  const raw = JSON.parse(fs.readFileSync(path.resolve(filePath), 'utf8'));
  const collections: Record<string, any[]> = raw.collections || raw;
  const connected = await connectMongo();
  if (!connected || !isLiveMongo()) {
    console.error('MONGODB_URI must be configured and reachable before restoring into MongoDB.');
    process.exit(1);
  }
  let inserted = 0;
  let skipped = 0;
  for (const [name, rawModel] of Object.entries(MONGO_MODELS)) {
    const model: any = rawModel;
    const docs = collections[name];
    if (!Array.isArray(docs) || !docs.length) continue;
    for (const doc of docs) {
      if (!doc?._id) continue;
      const exists = await model.exists({ _id: doc._id });
      if (exists) {
        skipped++;
        continue;
      }
      try {
        await model.create(doc);
        inserted++;
      } catch (err: any) {
        if (err?.code === 11000) skipped++;
        else throw err;
      }
    }
  }
  await mongoose.disconnect();
  console.log(`Safe merge complete. Inserted: ${inserted}, Skipped existing: ${skipped}`);
}

async function main() {
  const [cmd, arg, flag] = process.argv.slice(2);
  if (cmd === 'export') return exportBackup(arg);
  if (cmd === 'inspect' && arg) return inspectBackup(arg);
  if (cmd === 'restore' && arg && flag === '--confirm-merge') return restoreMerge(arg);
  console.log('Usage:');
  console.log('  npx tsx src/backup.ts export [output.json]');
  console.log('  npx tsx src/backup.ts inspect <backup.json>');
  console.log('  npx tsx src/backup.ts restore <backup.json> --confirm-merge');
  process.exit(1);
}

main().catch((err) => {
  console.error('Backup command failed:', err.message);
  process.exit(1);
});
