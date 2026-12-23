import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import mongoose, { Model } from 'mongoose';

const DATA_DIR = path.resolve(import.meta.dirname, '../.data');
const STORE_PATH = path.join(DATA_DIR, 'ggi-portal-store.json');
const LEGACY_TMP_STORE_PATH = path.resolve('/tmp/ggi-portal-store.json');

type PlainDoc = Record<string, any>;
type StoreData = Record<string, PlainDoc[]>;

function clonePlain<T>(v: T): T {
  if (v === undefined) return v;
  return JSON.parse(JSON.stringify(v));
}

let memoryStore: StoreData | null = null;

function isTestEnv() {
  return (
    process.env.NODE_ENV === 'test' ||
    Boolean(process.env.NODE_TEST_CONTEXT) ||
    process.argv.some((a) => a.includes('--test') || /\.test\.[cm]?[tj]s$/i.test(a))
  );
}

function loadStore(): StoreData {
  if (memoryStore) return memoryStore;
  if (!isTestEnv()) {
    const sourcePath = fs.existsSync(STORE_PATH)
      ? STORE_PATH
      : fs.existsSync(LEGACY_TMP_STORE_PATH)
        ? LEGACY_TMP_STORE_PATH
        : null;
    if (sourcePath) {
      try {
        memoryStore = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
        if (sourcePath === LEGACY_TMP_STORE_PATH) saveStore();
        return memoryStore!;
      } catch {
        memoryStore = {};
        return memoryStore;
      }
    }
  }
  memoryStore = {};
  return memoryStore;
}

function saveStore() {
  if (isTestEnv() || !memoryStore) return;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpFile = `${STORE_PATH}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(memoryStore));
    fs.renameSync(tmpFile, STORE_PATH);
  } catch {
    // ignore ephemeral disk write failures
  }
}

export function reloadStoreFromDisk(): StoreData {
  memoryStore = null;
  return loadStore();
}

export function getLocalStorePath(): string {
  return STORE_PATH;
}

export function resetMemoryStore() {
  memoryStore = {};
  if (!isTestEnv()) {
    for (const p of [STORE_PATH, LEGACY_TMP_STORE_PATH]) {
      if (fs.existsSync(p)) {
        try {
          fs.unlinkSync(p);
        } catch {
          // ignore
        }
      }
    }
  }
}

export function newObjectId(): string {
  return randomBytes(12).toString('hex');
}

export function isLiveMongo(): boolean {
  return mongoose.connection.readyState === 1;
}

const mongoState: { configured: boolean; lastError: string } = {
  configured: false,
  lastError: '',
};

export function sanitizeMongoMessage(msg: string): string {
  return String(msg || 'Connection failed').replace(/mongodb(?:\+srv)?:\/\/[^\s@]+@/gi, 'mongodb://***:***@');
}

function isPlaceholderMongoUri(uri: string): boolean {
  return /your_cluster|<cluster|<username|<password|your-cluster|example\.mongodb\.net/i.test(uri);
}

function getMongoCandidates(): Array<{ name: string; uri: string; isPlaceholder: boolean }> {
  const keys = ['MONGODB_URI', 'MONGO_URI', 'MONGO_URL', 'MONGODB_URL'] as const;
  const seen = new Set<string>();
  const real: Array<{ name: string; uri: string; isPlaceholder: boolean }> = [];
  const placeholders: Array<{ name: string; uri: string; isPlaceholder: boolean }> = [];
  for (const name of keys) {
    const raw = (process.env[name] || '').trim().replace(/^["']|["']$/g, '');
    if (!raw || seen.has(raw)) continue;
    seen.add(raw);
    const isPlaceholder = isPlaceholderMongoUri(raw);
    const entry = { name, uri: raw, isPlaceholder };
    if (isPlaceholder) placeholders.push(entry);
    else real.push(entry);
  }
  return [...real, ...placeholders];
}

function resolveMongoUri(): string {
  const candidates = getMongoCandidates();
  const real = candidates.find((c) => !c.isPlaceholder);
  return real ? real.uri : candidates[0]?.uri || '';
}

export function getMongoDiagnostics() {
  return {
    configured: mongoState.configured || getMongoCandidates().length > 0,
    connected: isLiveMongo(),
    error: isLiveMongo() ? '' : mongoState.lastError,
  };
}

let listenersAttached = false;

export async function connectMongo(): Promise<boolean> {
  const candidates = getMongoCandidates();
  mongoState.configured = candidates.length > 0;
  if (!candidates.length) {
    mongoState.lastError = '';
    console.log('MONGODB_URI not set — running with local workspace repository store');
    return false;
  }

  if (!listenersAttached) {
    listenersAttached = true;
    mongoose.connection.on('connected', () => {
      mongoState.lastError = '';
    });
    mongoose.connection.on('error', (err: any) => {
      mongoState.lastError = sanitizeMongoMessage(err?.message || 'MongoDB connection error');
      console.warn('MongoDB error:', mongoState.lastError);
    });
  }

  const actionable = candidates.filter((c) => !c.isPlaceholder);
  if (!actionable.length) {
    const names = candidates.map((c) => c.name).join(', ');
    mongoState.lastError = `Configured MongoDB variable(s) (${names}) still contain a placeholder host.`;
    console.warn(`MongoDB unavailable (${mongoState.lastError}) — running with local workspace repository store`);
    return false;
  }

  const skippedPlaceholders = candidates.filter((c) => c.isPlaceholder).map((c) => c.name);
  if (skippedPlaceholders.length) {
    console.warn(`Skipping placeholder MongoDB env var(s): ${skippedPlaceholders.join(', ')}`);
  }

  for (const candidate of actionable) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        await mongoose.connect(candidate.uri, {
          serverSelectionTimeoutMS: 10_000,
          connectTimeoutMS: 10_000,
          socketTimeoutMS: 45_000,
        });
        mongoState.lastError = '';
        console.log(`Connected to MongoDB (via ${candidate.name})`);
        return true;
      } catch (err: any) {
        mongoState.lastError = sanitizeMongoMessage(err?.message || 'Unable to reach MongoDB server');
        if (attempt === 1) {
          await new Promise((r) => setTimeout(r, 1200));
          continue;
        }
        console.warn(`MongoDB candidate ${candidate.name} unavailable (${mongoState.lastError})`);
      }
    }
  }
  console.warn(`MongoDB unavailable (${mongoState.lastError}) — running with local workspace repository store`);
  return false;
}

export async function migrateLocalStoreToMongo(modelsByCollection: Record<string, Model<any>>): Promise<number> {
  if (isTestEnv() || !isLiveMongo()) return 0;
  const sourcePath = fs.existsSync(STORE_PATH)
    ? STORE_PATH
    : fs.existsSync(LEGACY_TMP_STORE_PATH)
      ? LEGACY_TMP_STORE_PATH
      : null;
  if (!sourcePath) return 0;

  let localData: StoreData;
  try {
    localData = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
  } catch {
    return 0;
  }

  const userModel = modelsByCollection.users;
  const studentModel = modelsByCollection.students;
  if (!userModel || !studentModel) return 0;
  const [remoteUsers, remoteStudents] = await Promise.all([userModel.countDocuments(), studentModel.countDocuments()]);
  if (remoteUsers > 0 || remoteStudents > 0) return 0;

  let migratedCount = 0;
  for (const [collectionName, model] of Object.entries(modelsByCollection)) {
    const docs = localData[collectionName];
    if (!Array.isArray(docs) || !docs.length) continue;
    const remoteCount = await model.countDocuments();
    if (remoteCount > 0) continue;
    try {
      await model.insertMany(docs, { ordered: false });
      migratedCount += docs.length;
    } catch {
      for (const doc of docs) {
        try {
          await model.create(doc);
          migratedCount += 1;
        } catch {
          // skip conflicting/duplicate entries
        }
      }
    }
  }
  if (migratedCount > 0) console.log(`Migrated ${migratedCount} local records into MongoDB`);
  return migratedCount;
}

function getByPath(obj: any, dotPath: string): any {
  if (!obj || typeof obj !== 'object') return undefined;
  if (dotPath in obj) return obj[dotPath];
  const parts = dotPath.split('.');
  let cur = obj;
  for (const p of parts) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = cur[p];
  }
  return cur;
}

function setByPath(obj: any, dotPath: string, value: any) {
  const parts = dotPath.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const p = parts[i];
    if (cur[p] == null || typeof cur[p] !== 'object') cur[p] = {};
    cur = cur[p];
  }
  cur[parts[parts.length - 1]] = value;
}

function unsetByPath(obj: any, dotPath: string) {
  const parts = dotPath.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (cur[parts[i]] == null || typeof cur[parts[i]] !== 'object') return;
    cur = cur[parts[i]];
  }
  delete cur[parts[parts.length - 1]];
}

function toComparable(v: any): any {
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) {
    const t = Date.parse(v);
    if (!Number.isNaN(t)) return t;
  }
  return v;
}

function matchesCondition(actual: any, expected: any): boolean {
  if (expected instanceof RegExp) {
    return typeof actual === 'string' && expected.test(actual);
  }
  if (expected && typeof expected === 'object' && !Array.isArray(expected) && !(expected instanceof Date)) {
    const ops = Object.keys(expected);
    if (ops.some((k) => k.startsWith('$'))) {
      for (const op of ops) {
        const val = expected[op];
        if (op === '$ne') {
          if (actual != null && val != null && String(actual) === String(val)) return false;
          if (actual === val) return false;
        } else if (op === '$gt') {
          if (!(toComparable(actual) > toComparable(val))) return false;
        } else if (op === '$gte') {
          if (!(toComparable(actual) >= toComparable(val))) return false;
        } else if (op === '$lt') {
          if (!(toComparable(actual) < toComparable(val))) return false;
        } else if (op === '$lte') {
          if (!(toComparable(actual) <= toComparable(val))) return false;
        } else if (op === '$in') {
          const list = Array.isArray(val) ? val : [];
          if (!list.some((x) => String(x) === String(actual))) return false;
        } else if (op === '$nin') {
          const list = Array.isArray(val) ? val : [];
          if (list.some((x) => String(x) === String(actual))) return false;
        }
      }
      return true;
    }
  }
  if (actual instanceof Date && expected instanceof Date) return actual.getTime() === expected.getTime();
  if (typeof actual === 'string' && expected instanceof Date) return new Date(actual).getTime() === expected.getTime();
  if (Array.isArray(actual) && !Array.isArray(expected)) {
    return actual.some((item) => String(item) === String(expected));
  }
  if (actual != null && expected != null && typeof actual !== 'object' && typeof expected !== 'object') {
    return String(actual) === String(expected) && actual == expected;
  }
  return actual === expected;
}

function matchesFilter(doc: PlainDoc, filter: PlainDoc = {}): boolean {
  for (const [key, val] of Object.entries(filter)) {
    if (key === '$or' && Array.isArray(val)) {
      if (!val.some((sub) => matchesFilter(doc, sub))) return false;
      continue;
    }
    if (key === '$and' && Array.isArray(val)) {
      if (!val.every((sub) => matchesFilter(doc, sub))) return false;
      continue;
    }
    const actual = key === 'id' || key === '_id' ? doc._id : getByPath(doc, key);
    if (!matchesCondition(actual, val)) return false;
  }
  return true;
}

function defMethod(target: any, name: string, fn: Function) {
  Object.defineProperty(target, name, {
    value: fn,
    enumerable: false,
    configurable: true,
    writable: true,
  });
}

function wrapDoc(collection: string, raw: PlainDoc, uniqueFields: string[][], defaults: PlainDoc): any {
  const doc: any = raw;
  Object.defineProperty(doc, 'id', {
    get() {
      return String(doc._id);
    },
    enumerable: true,
    configurable: true,
  });
  defMethod(doc, 'get', (k: string) => getByPath(doc, k));
  defMethod(doc, 'set', (kOrObj: string | PlainDoc, val?: any) => {
    if (typeof kOrObj === 'string') {
      setByPath(doc, kOrObj, val);
    } else if (kOrObj && typeof kOrObj === 'object') {
      for (const [k, v] of Object.entries(kOrObj)) setByPath(doc, k, v);
    }
    return doc;
  });
  defMethod(doc, 'save', async () => {
    const store = loadStore();
    const list = (store[collection] ||= []);
    doc.updatedAt = new Date().toISOString();
    const plain = clonePlain(doc);
    const idx = list.findIndex((x) => String(x._id) === String(doc._id));
    checkUnique(list, plain, uniqueFields, idx);
    if (idx === -1) list.push(plain);
    else list[idx] = plain;
    saveStore();
    return wrapDoc(collection, plain, uniqueFields, defaults);
  });
  defMethod(doc, 'updateOne', async (update: PlainDoc) => {
    applyUpdate(doc, update);
    doc.updatedAt = new Date().toISOString();
    const store = loadStore();
    const list = (store[collection] ||= []);
    const idx = list.findIndex((x) => String(x._id) === String(doc._id));
    if (idx !== -1) list[idx] = clonePlain(doc);
    saveStore();
    return { modifiedCount: 1 };
  });
  if (Array.isArray(doc.modules)) {
    doc.modules = doc.modules.map((m: any) => {
      if (m && typeof m === 'object') {
        defMethod(m, 'set', (obj: PlainDoc) => Object.assign(m, obj));
      }
      return m;
    });
  }
  for (const [k, v] of Object.entries(defaults)) {
    if (doc[k] === undefined) doc[k] = typeof v === 'function' ? v() : clonePlain(v);
  }
  return doc;
}

function checkUnique(list: PlainDoc[], candidate: PlainDoc, uniqueFields: string[][], skipIdx = -1) {
  for (const fields of uniqueFields) {
    const conflict = list.some((other, idx) => {
      if (idx === skipIdx) return false;
      return fields.every((f) => {
        const a = getByPath(other, f);
        const b = getByPath(candidate, f);
        return a !== undefined && b !== undefined && String(a).toLowerCase() === String(b).toLowerCase();
      });
    });
    if (conflict) {
      const err: any = new Error(`Duplicate key on ${fields.join(',')}`);
      err.code = 11000;
      throw err;
    }
  }
}

function applyUpdate(doc: PlainDoc, update: PlainDoc) {
  for (const [k, v] of Object.entries(update)) {
    if (k === '$set' && v && typeof v === 'object') {
      for (const [sk, sv] of Object.entries(v)) setByPath(doc, sk, sv);
    } else if (k === '$unset' && v && typeof v === 'object') {
      for (const uk of Object.keys(v)) unsetByPath(doc, uk);
    } else if (k === '$inc' && v && typeof v === 'object') {
      for (const [ik, iv] of Object.entries(v)) {
        const prev = Number(getByPath(doc, ik) || 0);
        setByPath(doc, ik, prev + Number(iv));
      }
    } else if (k === '$push' && v && typeof v === 'object') {
      for (const [pk, pv] of Object.entries(v)) {
        const arr = getByPath(doc, pk);
        if (Array.isArray(arr)) arr.push(pv);
        else setByPath(doc, pk, [pv]);
      }
    } else if (!k.startsWith('$')) {
      setByPath(doc, k, v);
    }
  }
}

function normalizeSort(sortArg: any): Array<[string, 1 | -1]> {
  if (!sortArg) return [];
  if (typeof sortArg === 'string') {
    return sortArg
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => (part.startsWith('-') ? [part.slice(1), -1] : [part, 1]));
  }
  return Object.entries(sortArg).map(([k, v]) => [k, Number(v) < 0 ? -1 : 1]);
}

class MemoryQuery {
  private sortSpec: Array<[string, 1 | -1]> = [];
  private skipCount = 0;
  private limitCount = Infinity;
  private selectFields: string[] | null = null;
  private isLean = false;

  constructor(private execFn: () => Promise<any>) {}

  sort(spec: any) {
    this.sortSpec = normalizeSort(spec);
    return this;
  }
  skip(n: number) {
    this.skipCount = Math.max(0, n);
    return this;
  }
  limit(n: number) {
    this.limitCount = Math.max(0, n);
    return this;
  }
  select(spec: string) {
    this.selectFields = spec.trim().split(/\s+/).filter(Boolean);
    return this;
  }
  lean() {
    this.isLean = true;
    return this;
  }
  async exec() {
    let res = await this.execFn();
    if (Array.isArray(res)) {
      if (this.sortSpec.length) {
        res = [...res].sort((a, b) => {
          for (const [field, dir] of this.sortSpec) {
            const av = getByPath(a, field);
            const bv = getByPath(b, field);
            if (av === bv) continue;
            if (av == null) return 1 * dir;
            if (bv == null) return -1 * dir;
            if (av < bv) return -1 * dir;
            if (av > bv) return 1 * dir;
          }
          return 0;
        });
      }
      if (this.skipCount) res = res.slice(this.skipCount);
      if (Number.isFinite(this.limitCount)) res = res.slice(0, this.limitCount);
      if (this.selectFields) {
        const fields = this.selectFields;
        res = res.map((d: any) => {
          const out: PlainDoc = { _id: d._id, id: String(d._id) };
          for (const f of fields) {
            if (f.startsWith('-')) continue;
            if (d[f] !== undefined) out[f] = d[f];
          }
          return out;
        });
      }
      if (this.isLean) res = res.map((d: any) => ({ ...clonePlain(d), id: String(d._id) }));
    } else if (res && this.selectFields) {
      const out: PlainDoc = { _id: res._id, id: String(res._id) };
      for (const f of this.selectFields) {
        if (!f.startsWith('-') && res[f] !== undefined) out[f] = res[f];
      }
      res = out;
    } else if (res && this.isLean) {
      res = { ...clonePlain(res), id: String(res._id) };
    }
    return res;
  }
  then<TResult1 = any, TResult2 = never>(
    onfulfilled?: ((value: any) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ) {
    return this.exec().then(onfulfilled, onrejected);
  }
}

export interface RepoOptions {
  unique?: string[][];
  defaults?: PlainDoc;
  lowercase?: string[];
  hasCustomId?: boolean;
}

export function createRepo(mongooseModel: Model<any>, collectionName: string, opts: RepoOptions = {}) {
  const uniqueFields = opts.unique ?? [];
  const defaults = opts.defaults ?? {};
  const lowercase = opts.lowercase ?? [];

  const prepareDoc = (data: PlainDoc) => {
    const copy = clonePlain(data);
    if (!copy._id) copy._id = newObjectId();
    for (const f of lowercase) {
      if (typeof copy[f] === 'string') copy[f] = copy[f].trim().toLowerCase();
    }
    const now = new Date().toISOString();
    if (!copy.createdAt) copy.createdAt = now;
    copy.updatedAt = now;
    return wrapDoc(collectionName, copy, uniqueFields, defaults);
  };

  return {
    model: mongooseModel,
    newInstance(data: PlainDoc) {
      return prepareDoc(data);
    },
    find(filter: PlainDoc = {}) {
      if (isLiveMongo()) return mongooseModel.find(filter) as any;
      return new MemoryQuery(async () => {
        const list = (loadStore()[collectionName] ||= []);
        return list.filter((d) => matchesFilter(d, filter)).map((d) => wrapDoc(collectionName, clonePlain(d), uniqueFields, defaults));
      });
    },
    findOne(filter: PlainDoc = {}) {
      if (isLiveMongo()) return mongooseModel.findOne(filter) as any;
      return new MemoryQuery(async () => {
        const list = (loadStore()[collectionName] ||= []);
        const found = list.find((d) => matchesFilter(d, filter));
        return found ? wrapDoc(collectionName, clonePlain(found), uniqueFields, defaults) : null;
      });
    },
    findById(id: string) {
      if (isLiveMongo()) return mongooseModel.findById(id) as any;
      return new MemoryQuery(async () => {
        if (!id) return null;
        const list = (loadStore()[collectionName] ||= []);
        const found = list.find((d) => String(d._id) === String(id));
        return found ? wrapDoc(collectionName, clonePlain(found), uniqueFields, defaults) : null;
      });
    },
    async create(data: PlainDoc) {
      if (isLiveMongo()) return (await mongooseModel.create(data)) as any;
      const store = loadStore();
      const list = (store[collectionName] ||= []);
      const doc = prepareDoc(data);
      const plain = clonePlain(doc);
      checkUnique(list, plain, uniqueFields);
      list.push(plain);
      saveStore();
      return doc;
    },
    async findByIdAndUpdate(id: string, update: PlainDoc, options: { upsert?: boolean; new?: boolean } = {}) {
      if (isLiveMongo()) return mongooseModel.findByIdAndUpdate(id, update, options) as any;
      const store = loadStore();
      const list = (store[collectionName] ||= []);
      const idx = list.findIndex((d) => String(d._id) === String(id));
      if (idx === -1) {
        if (!options.upsert) return null;
        const created = prepareDoc({ _id: id });
        applyUpdate(created, update);
        const plain = clonePlain(created);
        checkUnique(list, plain, uniqueFields);
        list.push(plain);
        saveStore();
        return wrapDoc(collectionName, plain, uniqueFields, defaults);
      }
      const prev = clonePlain(list[idx]);
      const next = clonePlain(list[idx]);
      applyUpdate(next, update);
      next.updatedAt = new Date().toISOString();
      checkUnique(list, next, uniqueFields, idx);
      list[idx] = next;
      saveStore();
      return wrapDoc(collectionName, options.new ? clonePlain(next) : prev, uniqueFields, defaults);
    },
    async findOneAndUpdate(filter: PlainDoc, update: PlainDoc, options: { upsert?: boolean; new?: boolean; setDefaultsOnInsert?: boolean } = {}) {
      if (isLiveMongo()) return mongooseModel.findOneAndUpdate(filter, update, options) as any;
      const store = loadStore();
      const list = (store[collectionName] ||= []);
      const idx = list.findIndex((d) => matchesFilter(d, filter));
      if (idx === -1) {
        if (!options.upsert) return null;
        const seed: PlainDoc = {};
        for (const [k, v] of Object.entries(filter)) {
          if (!k.startsWith('$') && (typeof v !== 'object' || v === null)) seed[k] = v;
        }
        const created = prepareDoc(seed);
        applyUpdate(created, update);
        const plain = clonePlain(created);
        checkUnique(list, plain, uniqueFields);
        list.push(plain);
        saveStore();
        return wrapDoc(collectionName, plain, uniqueFields, defaults);
      }
      const prev = clonePlain(list[idx]);
      const next = clonePlain(list[idx]);
      applyUpdate(next, update);
      next.updatedAt = new Date().toISOString();
      checkUnique(list, next, uniqueFields, idx);
      list[idx] = next;
      saveStore();
      return wrapDoc(collectionName, options.new ? clonePlain(next) : prev, uniqueFields, defaults);
    },
    async updateMany(filter: PlainDoc, update: PlainDoc) {
      if (isLiveMongo()) return mongooseModel.updateMany(filter, update) as any;
      const list = (loadStore()[collectionName] ||= []);
      let count = 0;
      for (const d of list) {
        if (matchesFilter(d, filter)) {
          applyUpdate(d, update);
          d.updatedAt = new Date().toISOString();
          count++;
        }
      }
      saveStore();
      return { modifiedCount: count };
    },
    async deleteOne(filter: PlainDoc) {
      if (isLiveMongo()) return mongooseModel.deleteOne(filter) as any;
      const list = (loadStore()[collectionName] ||= []);
      const idx = list.findIndex((d) => matchesFilter(d, filter));
      if (idx === -1) return { deletedCount: 0 };
      list.splice(idx, 1);
      saveStore();
      return { deletedCount: 1 };
    },
    async exists(filter: PlainDoc) {
      if (isLiveMongo()) return mongooseModel.exists(filter) as any;
      const list = (loadStore()[collectionName] ||= []);
      const found = list.find((d) => matchesFilter(d, filter));
      return found ? { _id: found._id } : null;
    },
    async countDocuments(filter: PlainDoc = {}) {
      if (isLiveMongo()) return mongooseModel.countDocuments(filter) as any;
      const list = (loadStore()[collectionName] ||= []);
      return list.filter((d) => matchesFilter(d, filter)).length;
    },
  };
}
