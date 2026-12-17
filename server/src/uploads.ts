import type { Express, RequestHandler } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import { UploadAsset, type Role } from './models.js';
import PDFDocument from 'pdfkit';

export const UPLOAD_DIR = path.resolve(import.meta.dirname, '../uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export function isPdfSupportedImage(filePath: string): boolean {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(8);
    const bytesRead = fs.readSync(fd, buf, 0, 8, 0);
    fs.closeSync(fd);
    const isJpeg = bytesRead >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    const isPng = bytesRead >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    if (!isJpeg && !isPng) return false;
    const probe = new PDFDocument({ size: 'A4', margin: 0 });
    probe.image(filePath, 0, 0, { width: 10 });
    return true;
  } catch {
    return false;
  }
}

export function resolveImageFileForPdf(urlPath: string | undefined): string | null {
  if (!urlPath || typeof urlPath !== 'string') return null;
  const clean = urlPath.split('?')[0].trim();
  if (clean.startsWith('/api/uploads/')) {
    const name = path.basename(clean.slice('/api/uploads/'.length));
    if (!/^[a-zA-Z0-9._-]+$/.test(name)) return null;
    const resolved = path.resolve(UPLOAD_DIR, name);
    if (!resolved.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(resolved)) return null;
    return isPdfSupportedImage(resolved) ? resolved : null;
  }
  if (clean.startsWith('/assets/')) {
    const rel = clean.slice(1);
    const candidateDirs = [
      path.resolve(import.meta.dirname, '../../client/public'),
      path.resolve(import.meta.dirname, '../../client/dist'),
      path.resolve(import.meta.dirname, '../../public'),
    ];
    for (const baseDir of candidateDirs) {
      const resolved = path.resolve(baseDir, rel);
      if (resolved.startsWith(baseDir + path.sep) && fs.existsSync(resolved) && isPdfSupportedImage(resolved)) {
        return resolved;
      }
    }
  }
  return null;
}

export async function ensureImageFileForPdf(urlPath: string | undefined): Promise<string | null> {
  const existing = resolveImageFileForPdf(urlPath);
  if (existing) return existing;
  if (!urlPath || typeof urlPath !== 'string') return null;
  const clean = urlPath.split('?')[0].trim();
  if (!clean.startsWith('/api/uploads/')) return null;
  const name = path.basename(clean.slice('/api/uploads/'.length));
  if (!/^[a-zA-Z0-9._-]+$/.test(name)) return null;
  const asset: any = await UploadAsset.findOne({ filename: name }).lean();
  if (!asset?.dataBase64) return null;
  const resolved = path.resolve(UPLOAD_DIR, name);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep)) return null;
  try {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    fs.writeFileSync(resolved, Buffer.from(asset.dataBase64, 'base64'));
    return isPdfSupportedImage(resolved) ? resolved : null;
  } catch {
    return null;
  }
}

const ALLOWED_EXT = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.doc', '.docx', '.txt', '.csv']);
const ALLOWED_MIME = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'text/csv',
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${Date.now()}-${randomBytes(8).toString('hex')}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXT.has(ext) || !ALLOWED_MIME.has(file.mimetype)) {
      return cb(new Error('Unsupported file type. Allowed: PDF, PNG, JPG, WEBP, DOC, DOCX, TXT, CSV (max 5 MB).'));
    }
    cb(null, true);
  },
});

export function uploads(app: Express, allow: (...r: Role[]) => RequestHandler) {
  app.post('/api/upload', allow(), (req, res) => {
    upload.single('file')(req, res, async (err: any) => {
      if (err) return void res.status(400).json({ error: err.message || 'Upload failed' });
      if (!req.file) return void res.status(400).json({ error: 'Select a file to upload' });
      try {
        const buf = fs.readFileSync(req.file.path);
        await UploadAsset.create({
          filename: req.file.filename,
          originalName: req.file.originalname,
          mimeType: req.file.mimetype,
          size: req.file.size,
          dataBase64: buf.toString('base64'),
        });
      } catch (dbErr) {
        console.warn('Upload persisted to disk; DB asset write skipped:', (dbErr as Error).message);
      }
      res.status(201).json({
        filename: req.file.filename,
        originalName: req.file.originalname,
        size: req.file.size,
        url: `/api/uploads/${req.file.filename}`,
      });
    });
  });

  app.get('/api/uploads/:filename', allow(), async (req, res) => {
    const name = path.basename(String(req.params.filename));
    if (!/^[a-zA-Z0-9._-]+$/.test(name)) return void res.status(400).json({ error: 'Invalid filename' });
    const resolved = path.resolve(UPLOAD_DIR, name);
    if (!resolved.startsWith(UPLOAD_DIR + path.sep)) return void res.status(400).json({ error: 'Invalid filename' });

    if (!fs.existsSync(resolved)) {
      const asset: any = await UploadAsset.findOne({ filename: name }).lean();
      if (!asset?.dataBase64) return void res.status(404).json({ error: 'File not found' });
      try {
        fs.mkdirSync(UPLOAD_DIR, { recursive: true });
        fs.writeFileSync(resolved, Buffer.from(asset.dataBase64, 'base64'));
      } catch {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        if (asset.mimeType) res.type(asset.mimeType);
        return void res.send(Buffer.from(asset.dataBase64, 'base64'));
      }
    }

    const ext = path.extname(name).toLowerCase();
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) {
      return void res.sendFile(resolved);
    }
    res.download(resolved, name);
  });
}
