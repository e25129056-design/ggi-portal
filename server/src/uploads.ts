import type { Express, RequestHandler } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import { CourseRegistration, Material, Student, UploadAsset, User, type Role } from './models.js';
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

const STAFF_UPLOAD_ROLES = new Set<string>([
  'Super Administrator',
  'Administrator',
  'President',
  'Academic Registrar',
  'Registrar',
  'Academic Director',
  'Dean',
  'Head of Department',
  'Admissions Officer',
  'Examination Officer',
  'Finance Officer',
  'Lecturer',
  'Research Supervisor',
]);

function matchesMagicBytes(buf: Buffer, ext: string): boolean {
  if (!buf || buf.length === 0) return false;
  if (ext === '.pdf') return buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === '%PDF';
  if (ext === '.png') {
    return buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (ext === '.webp') {
    return buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  if (ext === '.doc') {
    // OLE2 compound document header
    return buf.length >= 8 && buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0;
  }
  if (ext === '.docx') {
    // ZIP container header
    return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07);
  }
  if (ext === '.txt' || ext === '.csv') {
    // Disallow NUL bytes (binary executables disguised as text)
    return !buf.subarray(0, Math.min(buf.length, 2048)).includes(0x00);
  }
  return false;
}

export function uploads(app: Express, allow: (...r: Role[]) => RequestHandler) {
  app.post('/api/upload', allow(), (req, res) => {
    upload.single('file')(req, res, async (err: any) => {
      if (err) return void res.status(400).json({ error: err.message || 'Upload failed' });
      if (!req.file) return void res.status(400).json({ error: 'Select a file to upload' });
      const ext = path.extname(req.file.filename).toLowerCase();
      let buf: Buffer;
      try {
        buf = fs.readFileSync(req.file.path);
      } catch {
        return void res.status(400).json({ error: 'Unable to read uploaded file' });
      }
      if (!matchesMagicBytes(buf, ext)) {
        try {
          fs.unlinkSync(req.file.path);
        } catch {
          // ignore cleanup failure
        }
        return void res.status(400).json({ error: 'Uploaded file contents do not match the declared file type.' });
      }
      try {
        await UploadAsset.create({
          filename: req.file.filename,
          originalName: req.file.originalname,
          mimeType: req.file.mimetype,
          size: req.file.size,
          uploadedBy: res.locals.user.id,
          visibility: 'private',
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

  app.get('/api/uploads/:filename', async (req, res, next) => {
    const name = path.basename(String(req.params.filename));
    if (!/^[a-zA-Z0-9._-]+$/.test(name)) return void res.status(400).json({ error: 'Invalid filename' });
    const resolved = path.resolve(UPLOAD_DIR, name);
    if (!resolved.startsWith(UPLOAD_DIR + path.sep)) return void res.status(400).json({ error: 'Invalid filename' });

    const asset: any = await UploadAsset.findOne({ filename: name }).lean();
    const isPublic = asset?.visibility === 'public';

    const serveFile = () => {
      if (!fs.existsSync(resolved)) {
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
    };

    if (isPublic) return void serveFile();

    return allow()(req, res, async () => {
      try {
        const user = res.locals.user;
        const isStaff = STAFF_UPLOAD_ROLES.has(user.role);
        const isOwner = asset?.uploadedBy && String(asset.uploadedBy) === String(user.id);
        const fileUrl = `/api/uploads/${name}`;

        if (!isStaff && !isOwner) {
          const [ownAvatar, stuDoc, materials] = await Promise.all([
            User.exists({ _id: user.id, avatarUrl: fileUrl }),
            Student.findOne({ $or: [{ userId: user.id }, { email: String(user.email || '').toLowerCase() }] }).lean(),
            Material.find({ fileUrl }).lean(),
          ]);
          const stuAvatar = Boolean(stuDoc && (stuDoc as any).avatarUrl === fileUrl);
          let enrolledCourseMaterial = false;
          if (materials.length > 0 && stuDoc && user.role === 'Student') {
            const courseIds = materials.map((m: any) => String(m.courseId)).filter(Boolean);
            if (courseIds.length > 0) {
              enrolledCourseMaterial = Boolean(
                await CourseRegistration.exists({
                  studentId: String((stuDoc as any)._id),
                  courseId: { $in: courseIds },
                  status: 'Approved',
                })
              );
            }
          }
          if (!ownAvatar && !stuAvatar && !enrolledCourseMaterial) {
            return void res.status(403).json({ error: 'You do not have permission to access this file.' });
          }
        }
        serveFile();
      } catch (err) {
        next(err);
      }
    });
  });
}
