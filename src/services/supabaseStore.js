const { createClient } = require('@supabase/supabase-js');
const crypto = require('crypto');

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const STORAGE_BUCKET = process.env.SUPABASE_STORAGE_BUCKET || 'academic-storage';

let client = null;
let storageReady = false;

function getClient() {
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}

async function ensureStorageBucket() {
  if (storageReady) return;
  const supabase = getClient();
  const { data: buckets, error } = await supabase.storage.listBuckets();
  if (error) throw error;
  const exists = buckets.some((b) => b.name === STORAGE_BUCKET);
  if (!exists) {
    const { error: createErr } = await supabase.storage.createBucket(STORAGE_BUCKET, {
      public: false,
      fileSizeLimit: 4 * 1024 * 1024,
    });
    if (createErr && !createErr.message.includes('already exists')) {
      throw createErr;
    }
  }
  storageReady = true;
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
  mode: 'supabase',

  async listBuckets() {
    const supabase = getClient();
    const [{ data: buckets, error: bErr }, { data: folders, error: fErr }, { data: files, error: fiErr }] =
      await Promise.all([
        supabase.from('buckets').select('*').order('created_at', { ascending: true }),
        supabase.from('folders').select('id, bucket_id'),
        supabase.from('files').select('id, bucket_id, size_bytes'),
      ]);

    if (bErr) throw bErr;
    if (fErr) throw fErr;
    if (fiErr) throw fiErr;

    const totalUsedBytes = files.reduce((sum, f) => sum + Number(f.size_bytes || 0), 0);

    const enriched = buckets.map((b) => {
      const folderCount = folders.filter((f) => f.bucket_id === b.id).length;
      const bucketFiles = files.filter((f) => f.bucket_id === b.id);
      const fileCount = bucketFiles.length;
      const sizeBytes = bucketFiles.reduce((sum, f) => sum + Number(f.size_bytes || 0), 0);
      return {
        ...b,
        item_count: folderCount + fileCount,
        folder_count: folderCount,
        file_count: fileCount,
        size_bytes: sizeBytes,
      };
    });

    return { buckets: enriched, total_used_bytes: totalUsedBytes };
  },

  async createBucket(name, description = '') {
    const supabase = getClient();
    const { data, error } = await supabase
      .from('buckets')
      .insert([{ name, description }])
      .select()
      .single();
    if (error) {
      if (error.code === '23505') {
        const err = new Error(`Bucket "${name}" sudah ada.`);
        err.status = 409;
        throw err;
      }
      throw error;
    }
    return data;
  },

  async deleteBucket(bucketId) {
    const supabase = getClient();
    await ensureStorageBucket();

    const { data: files, error: filesErr } = await supabase
      .from('files')
      .select('storage_path')
      .eq('bucket_id', bucketId);
    if (filesErr) throw filesErr;

    if (files && files.length > 0) {
      const paths = files.map((f) => f.storage_path);
      await supabase.storage.from(STORAGE_BUCKET).remove(paths);
    }

    const { error } = await supabase.from('buckets').delete().eq('id', bucketId);
    if (error) throw error;
    return { deleted: true };
  },

  async getBucketContents(bucketId, folderId = null) {
    const supabase = getClient();
    const { data: bucket, error: bErr } = await supabase
      .from('buckets')
      .select('*')
      .eq('id', bucketId)
      .single();

    if (bErr || !bucket) {
      const err = new Error('Bucket tidak ditemukan.');
      err.status = 404;
      throw err;
    }

    const [{ data: allFolders, error: fErr }, filesRes] = await Promise.all([
      supabase.from('folders').select('*').eq('bucket_id', bucketId).order('name', { ascending: true }),
      folderId
        ? supabase
            .from('files')
            .select('*')
            .eq('bucket_id', bucketId)
            .eq('folder_id', folderId)
            .order('name', { ascending: true })
        : supabase
            .from('files')
            .select('*')
            .eq('bucket_id', bucketId)
            .is('folder_id', null)
            .order('name', { ascending: true }),
    ]);

    if (fErr) throw fErr;
    if (filesRes.error) throw filesRes.error;

    const normalizedFolderId = folderId || null;
    const folders = allFolders.filter((f) => (f.parent_id || null) === normalizedFolderId);
    const breadcrumbs = normalizedFolderId ? buildFolderPath(allFolders, normalizedFolderId) : [];

    return {
      bucket,
      current_folder_id: normalizedFolderId,
      breadcrumbs,
      folders,
      files: filesRes.data,
    };
  },

  async createFolder(bucketId, name, parentId = null) {
    const supabase = getClient();
    const { data, error } = await supabase
      .from('folders')
      .insert([{ bucket_id: bucketId, parent_id: parentId || null, name }])
      .select()
      .single();

    if (error) {
      if (error.code === '23505') {
        const err = new Error(`Folder "${name}" sudah ada di lokasi ini.`);
        err.status = 409;
        throw err;
      }
      throw error;
    }
    return data;
  },

  async deleteFolder(folderId) {
    const supabase = getClient();
    await ensureStorageBucket();

    const { data: target, error: tErr } = await supabase
      .from('folders')
      .select('*')
      .eq('id', folderId)
      .single();
    if (tErr || !target) {
      const err = new Error('Folder tidak ditemukan.');
      err.status = 404;
      throw err;
    }

    const { data: allFolders } = await supabase
      .from('folders')
      .select('id, parent_id')
      .eq('bucket_id', target.bucket_id);

    const toDeleteIds = new Set([folderId]);
    let added = true;
    while (added) {
      added = false;
      for (const f of allFolders || []) {
        if (f.parent_id && toDeleteIds.has(f.parent_id) && !toDeleteIds.has(f.id)) {
          toDeleteIds.add(f.id);
          added = true;
        }
      }
    }

    const { data: filesToDelete } = await supabase
      .from('files')
      .select('storage_path')
      .in('folder_id', Array.from(toDeleteIds));

    if (filesToDelete && filesToDelete.length > 0) {
      await supabase.storage
        .from(STORAGE_BUCKET)
        .remove(filesToDelete.map((f) => f.storage_path));
    }

    const { error } = await supabase.from('folders').delete().eq('id', folderId);
    if (error) throw error;
    return { deleted: true };
  },

  async uploadFile({ bucketId, folderId = null, originalName, mimeType, buffer }) {
    const supabase = getClient();
    await ensureStorageBucket();

    const { data: bucket, error: bErr } = await supabase
      .from('buckets')
      .select('id, name')
      .eq('id', bucketId)
      .single();
    if (bErr || !bucket) {
      const err = new Error('Bucket tidak ditemukan.');
      err.status = 404;
      throw err;
    }

    const fileId = crypto.randomUUID();
    const safeName = originalName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `${bucket.name}/${fileId}_${safeName}`;

    const { error: uploadErr } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(storagePath, buffer, { contentType: mimeType, upsert: false });

    if (uploadErr) throw uploadErr;

    const { data: record, error: dbErr } = await supabase
      .from('files')
      .insert([
        {
          id: fileId,
          bucket_id: bucketId,
          folder_id: folderId || null,
          name: originalName,
          mime_type: mimeType,
          size_bytes: buffer.length,
          storage_path: storagePath,
        },
      ])
      .select()
      .single();

    if (dbErr) throw dbErr;
    return record;
  },

  async getFileForDownload(fileId) {
    const supabase = getClient();
    await ensureStorageBucket();

    const { data: file, error } = await supabase
      .from('files')
      .select('*')
      .eq('id', fileId)
      .single();
    if (error || !file) {
      const err = new Error('File tidak ditemukan.');
      err.status = 404;
      throw err;
    }

    const { data: signed, error: signErr } = await supabase.storage
      .from(STORAGE_BUCKET)
      .createSignedUrl(file.storage_path, 120, { download: file.name });
    if (signErr) throw signErr;

    return { file, signedUrl: signed.signedUrl };
  },

  async deleteFile(fileId) {
    const supabase = getClient();
    await ensureStorageBucket();

    const { data: file, error: fErr } = await supabase
      .from('files')
      .select('*')
      .eq('id', fileId)
      .single();
    if (fErr || !file) {
      const err = new Error('File tidak ditemukan.');
      err.status = 404;
      throw err;
    }

    await supabase.storage.from(STORAGE_BUCKET).remove([file.storage_path]);
    const { error } = await supabase.from('files').delete().eq('id', fileId);
    if (error) throw error;
    return { deleted: true };
  },

  async searchFiles(query, bucketId = null) {
    const supabase = getClient();
    const q = (query || '').trim();

    let filesQuery = supabase.from('files').select('*').order('created_at', { ascending: false });
    if (bucketId) filesQuery = filesQuery.eq('bucket_id', bucketId);
    if (q) filesQuery = filesQuery.ilike('name', `%${q}%`);

    const [{ data: files, error: fiErr }, { data: buckets, error: bErr }, { data: folders, error: foErr }] =
      await Promise.all([
        filesQuery,
        supabase.from('buckets').select('id, name'),
        supabase.from('folders').select('id, bucket_id, parent_id, name'),
      ]);

    if (fiErr) throw fiErr;
    if (bErr) throw bErr;
    if (foErr) throw foErr;

    const bucketMap = new Map(buckets.map((b) => [b.id, b]));
    const folderMap = new Map(folders.map((f) => [f.id, f]));

    return files.map((f) => {
      const bucket = bucketMap.get(f.bucket_id);
      const pathParts = f.folder_id
        ? buildFolderPath(
            folders.filter((fld) => fld.bucket_id === f.bucket_id),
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
