require('dotenv').config();
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const { getStore } = require('./services/storageService');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(process.cwd(), 'public')));

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.docx', '.xlsx', '.jpg', '.jpeg']);
const MAX_FILE_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB (aman untuk batas body Vercel Serverless)

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      const err = new Error(
        `Format file "${ext || 'tidak diketahui'}" tidak didukung. Gunakan PDF, DOCX, XLSX, atau JPG.`
      );
      err.status = 400;
      return cb(err);
    }
    cb(null, true);
  },
});

const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

// Health check & mode info
app.get('/api/health', (_req, res) => {
  const store = getStore();
  res.json({ ok: true, mode: store.mode });
});

// List all buckets
app.get(
  '/api/buckets',
  asyncHandler(async (_req, res) => {
    const store = getStore();
    const result = await store.listBuckets();
    res.json(result);
  })
);

// Create bucket
app.post(
  '/api/buckets',
  asyncHandler(async (req, res) => {
    const rawName = (req.body?.name || '').trim().toLowerCase();
    const description = (req.body?.description || '').trim();
    if (!rawName) {
      return res.status(400).json({ error: 'Nama bucket wajib diisi.' });
    }
    if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(rawName)) {
      return res.status(400).json({
        error:
          'Nama bucket hanya boleh huruf kecil, angka, dan tanda hubung (-), minimal 3 karakter (contoh: bucket-akademik).',
      });
    }
    const store = getStore();
    const bucket = await store.createBucket(rawName, description);
    res.status(201).json(bucket);
  })
);

// Delete bucket
app.delete(
  '/api/buckets/:bucketId',
  asyncHandler(async (req, res) => {
    const store = getStore();
    const result = await store.deleteBucket(req.params.bucketId);
    res.json(result);
  })
);

// Get bucket contents (folders + files in a folder)
app.get(
  '/api/buckets/:bucketId/contents',
  asyncHandler(async (req, res) => {
    const store = getStore();
    const folderId = req.query.folderId || null;
    const contents = await store.getBucketContents(req.params.bucketId, folderId);
    res.json(contents);
  })
);

// Create folder inside bucket
app.post(
  '/api/buckets/:bucketId/folders',
  asyncHandler(async (req, res) => {
    const name = (req.body?.name || '').trim();
    const parentId = req.body?.parentId || null;
    if (!name) {
      return res.status(400).json({ error: 'Nama folder wajib diisi.' });
    }
    if (/[\\/:*?"<>|]/.test(name)) {
      return res.status(400).json({ error: 'Nama folder mengandung karakter terlarang.' });
    }
    const store = getStore();
    const folder = await store.createFolder(req.params.bucketId, name, parentId);
    res.status(201).json(folder);
  })
);

// Delete folder
app.delete(
  '/api/folders/:folderId',
  asyncHandler(async (req, res) => {
    const store = getStore();
    const result = await store.deleteFolder(req.params.folderId);
    res.json(result);
  })
);

// Upload files to bucket / folder
app.post(
  '/api/buckets/:bucketId/files',
  upload.array('files', 10),
  asyncHandler(async (req, res) => {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: 'Pilih minimal satu file untuk diunggah.' });
    }
    const store = getStore();
    const folderId = req.body?.folderId || null;
    const uploaded = [];
    for (const file of req.files) {
      const record = await store.uploadFile({
        bucketId: req.params.bucketId,
        folderId,
        originalName: file.originalname,
        mimeType: file.mimetype || 'application/octet-stream',
        buffer: file.buffer,
      });
      uploaded.push(record);
    }
    res.status(201).json({ uploaded });
  })
);

// Download file
app.get(
  '/api/files/:fileId/download',
  asyncHandler(async (req, res) => {
    const store = getStore();
    const result = await store.getFileForDownload(req.params.fileId);
    if (result.signedUrl) {
      return res.redirect(result.signedUrl);
    }
    res.download(result.localPath, result.file.name);
  })
);

// Delete file
app.delete(
  '/api/files/:fileId',
  asyncHandler(async (req, res) => {
    const store = getStore();
    const result = await store.deleteFile(req.params.fileId);
    res.json(result);
  })
);

// Search files
app.get(
  '/api/search',
  asyncHandler(async (req, res) => {
    const store = getStore();
    const q = req.query.q || '';
    const bucketId = req.query.bucketId || null;
    const results = await store.searchFiles(q, bucketId);
    res.json({ results });
  })
);

// Error handler
app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ error: 'Ukuran file maksimal 4 MB per file.' });
  }
  const status = err.status || 500;
  res.status(status).json({ error: err.message || 'Terjadi kesalahan pada server.' });
});

module.exports = app;
