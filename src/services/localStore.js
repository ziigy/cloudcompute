const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(process.cwd(), 'local_data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(
      DB_FILE,
      JSON.stringify({ buckets: [], folders: [], files: [] }, null, 2),
      'utf8'
    );
  }
}

function readDb() {
  ensureDirs();
  const raw = fs.readFileSync(DB_FILE, 'utf8');
  return JSON.parse(raw);
}

function writeDb(db) {
  ensureDirs();
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf8');
}

function buildFolderPath(folders, folderId) {
  const parts = [];
  let currentId = folderId;
  const map = new Map(folders.map((f) => [f.id, f]));
  while (currentId && map.has(currentId)) {
    const f = map.get(currentId);
    parts.unshift({ id: f.id, name: f.name });
    currentId = f.parent_id;
  }
  return parts;
}

module.exports = {
  mode: 'local',

  async listBuckets() {
    const db = readDb();
    const totalUsedBytes = db.files.reduce((sum, f) => sum + (f.size_bytes || 0), 0);

    const buckets = db.buckets.map((b) => {
      const folderCount = db.folders.filter((f) => f.bucket_id === b.id).length;
      const bucketFiles = db.files.filter((f) => f.bucket_id === b.id);
      const fileCount = bucketFiles.length;
      const sizeBytes = bucketFiles.reduce((sum, f) => sum + (f.size_bytes || 0), 0);
      return {
        ...b,
        item_count: folderCount + fileCount,
        folder_count: folderCount,
        file_count: fileCount,
        size_bytes: sizeBytes,
      };
    });

    return { buckets, total_used_bytes: totalUsedBytes };
  },

  async createBucket(name, description = '') {
    const db = readDb();
    const exists = db.buckets.some((b) => b.name.toLowerCase() === name.toLowerCase());
    if (exists) {
      const err = new Error(`Bucket "${name}" sudah ada.`);
      err.status = 409;
      throw err;
    }
    const bucket = {
      id: crypto.randomUUID(),
      name,
      description,
      created_at: new Date().toISOString(),
    };
    db.buckets.push(bucket);
    writeDb(db);
    return bucket;
  },

  async deleteBucket(bucketId) {
    const db = readDb();
    const idx = db.buckets.findIndex((b) => b.id === bucketId);
    if (idx === -1) {
      const err = new Error('Bucket tidak ditemukan.');
      err.status = 404;
      throw err;
    }
    const filesToDelete = db.files.filter((f) => f.bucket_id === bucketId);
    for (const file of filesToDelete) {
      const fullPath = path.join(UPLOADS_DIR, file.storage_path);
      if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    }
    db.buckets.splice(idx, 1);
    db.folders = db.folders.filter((f) => f.bucket_id !== bucketId);
    db.files = db.files.filter((f) => f.bucket_id !== bucketId);
    writeDb(db);
    return { deleted: true };
  },

  async getBucketContents(bucketId, folderId = null) {
    const db = readDb();
    const bucket = db.buckets.find((b) => b.id === bucketId);
    if (!bucket) {
      const err = new Error('Bucket tidak ditemukan.');
      err.status = 404;
      throw err;
    }
    const normalizedFolderId = folderId || null;
    const folders = db.folders
      .filter((f) => f.bucket_id === bucketId && (f.parent_id || null) === normalizedFolderId)
      .sort((a, b) => a.name.localeCompare(b.name));

    const files = db.files
      .filter((f) => f.bucket_id === bucketId && (f.folder_id || null) === normalizedFolderId)
      .sort((a, b) => a.name.localeCompare(b.name));

    const breadcrumbs = normalizedFolderId
      ? buildFolderPath(db.folders.filter((f) => f.bucket_id === bucketId), normalizedFolderId)
      : [];

    return { bucket, current_folder_id: normalizedFolderId, breadcrumbs, folders, files };
  },

  async createFolder(bucketId, name, parentId = null) {
    const db = readDb();
    const bucket = db.buckets.find((b) => b.id === bucketId);
    if (!bucket) {
      const err = new Error('Bucket tidak ditemukan.');
      err.status = 404;
      throw err;
    }
    const normalizedParentId = parentId || null;
    const duplicate = db.folders.some(
      (f) =>
        f.bucket_id === bucketId &&
        (f.parent_id || null) === normalizedParentId &&
        f.name.toLowerCase() === name.toLowerCase()
    );
    if (duplicate) {
      const err = new Error(`Folder "${name}" sudah ada di lokasi ini.`);
      err.status = 409;
      throw err;
    }
    const folder = {
      id: crypto.randomUUID(),
      bucket_id: bucketId,
      parent_id: normalizedParentId,
      name,
      created_at: new Date().toISOString(),
    };
    db.folders.push(folder);
    writeDb(db);
    return folder;
  },

  async deleteFolder(folderId) {
    const db = readDb();
    const target = db.folders.find((f) => f.id === folderId);
    if (!target) {
      const err = new Error('Folder tidak ditemukan.');
      err.status = 404;
      throw err;
    }

    const toDeleteIds = new Set([folderId]);
    let added = true;
    while (added) {
      added = false;
      for (const f of db.folders) {
        if (f.parent_id && toDeleteIds.has(f.parent_id) && !toDeleteIds.has(f.id)) {
          toDeleteIds.add(f.id);
          added = true;
        }
      }
    }

    const filesToDelete = db.files.filter((f) => f.folder_id && toDeleteIds.has(f.folder_id));
    for (const file of filesToDelete) {
      const fullPath = path.join(UPLOADS_DIR, file.storage_path);
      if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    }

    db.folders = db.folders.filter((f) => !toDeleteIds.has(f.id));
    db.files = db.files.filter((f) => !(f.folder_id && toDeleteIds.has(f.folder_id)));
    writeDb(db);
    return { deleted: true };
  },

  async uploadFile({ bucketId, folderId = null, originalName, mimeType, buffer }) {
    const db = readDb();
    const bucket = db.buckets.find((b) => b.id === bucketId);
    if (!bucket) {
      const err = new Error('Bucket tidak ditemukan.');
      err.status = 404;
      throw err;
    }

    const fileId = crypto.randomUUID();
    const safeName = originalName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `${bucket.name}/${fileId}_${safeName}`;
    const destPath = path.join(UPLOADS_DIR, storagePath);
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.writeFileSync(destPath, buffer);

    const record = {
      id: fileId,
      bucket_id: bucketId,
      folder_id: folderId || null,
      name: originalName,
      mime_type: mimeType,
      size_bytes: buffer.length,
      storage_path: storagePath,
      created_at: new Date().toISOString(),
    };
    db.files.push(record);
    writeDb(db);
    return record;
  },

  async getFileForDownload(fileId) {
    const db = readDb();
    const file = db.files.find((f) => f.id === fileId);
    if (!file) {
      const err = new Error('File tidak ditemukan.');
      err.status = 404;
      throw err;
    }
    const fullPath = path.join(UPLOADS_DIR, file.storage_path);
    if (!fs.existsSync(fullPath)) {
      const err = new Error('File fisik tidak ditemukan di penyimpanan.');
      err.status = 404;
      throw err;
    }
    return { file, localPath: fullPath };
  },

  async deleteFile(fileId) {
    const db = readDb();
    const idx = db.files.findIndex((f) => f.id === fileId);
    if (idx === -1) {
      const err = new Error('File tidak ditemukan.');
      err.status = 404;
      throw err;
    }
    const file = db.files[idx];
    const fullPath = path.join(UPLOADS_DIR, file.storage_path);
    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    db.files.splice(idx, 1);
    writeDb(db);
    return { deleted: true };
  },

  async searchFiles(query, bucketId = null) {
    const db = readDb();
    const q = (query || '').trim().toLowerCase();
    const bucketMap = new Map(db.buckets.map((b) => [b.id, b]));
    const folderMap = new Map(db.folders.map((f) => [f.id, f]));

    const matched = db.files.filter((f) => {
      if (bucketId && f.bucket_id !== bucketId) return false;
      if (!q) return true;
      return f.name.toLowerCase().includes(q);
    });

    return matched.map((f) => {
      const bucket = bucketMap.get(f.bucket_id);
      const pathParts = f.folder_id
        ? buildFolderPath(
            db.folders.filter((fld) => fld.bucket_id === f.bucket_id),
            f.folder_id
          ).map((p) => p.name)
        : [];
      const folder = f.folder_id ? folderMap.get(f.folder_id) : null;
      return {
        ...f,
        bucket_name: bucket ? bucket.name : '',
        folder_name: folder ? folder.name : null,
        folder_path: pathParts.length ? `${bucket?.name}/${pathParts.join('/')}` : bucket?.name || '',
      };
    });
  },
};
