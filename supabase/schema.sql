-- Skema Database PostgreSQL untuk Aplikasi Simulasi Bucket Storage
-- Jalankan script ini di Supabase -> SQL Editor

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Tabel Buckets
CREATE TABLE IF NOT EXISTS buckets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT UNIQUE NOT NULL,
  description TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Tabel Folders (mendukung nested folder melalui parent_id)
CREATE TABLE IF NOT EXISTS folders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_id UUID NOT NULL REFERENCES buckets(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES folders(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (bucket_id, parent_id, name)
);

-- 3. Tabel Files
CREATE TABLE IF NOT EXISTS files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_id UUID NOT NULL REFERENCES buckets(id) ON DELETE CASCADE,
  folder_id UUID REFERENCES folders(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes BIGINT NOT NULL DEFAULT 0,
  storage_path TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indeks untuk mempercepat pencarian file berdasarkan nama & filter bucket
CREATE INDEX IF NOT EXISTS idx_files_name ON files USING btree (lower(name));
CREATE INDEX IF NOT EXISTS idx_files_bucket_folder ON files (bucket_id, folder_id);
CREATE INDEX IF NOT EXISTS idx_folders_bucket_parent ON folders (bucket_id, parent_id);

-- Catatan Storage Bucket di Supabase:
-- Buat 1 Storage Bucket di menu Storage Supabase dengan nama: academic-storage
-- (atau biarkan backend membuatnya otomatis saat pertama kali dijalankan).
