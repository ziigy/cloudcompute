# Aplikasi Simulasi Bucket Storage — UAS Cloud Computing

Aplikasi penyimpanan data berbasis web (simulasi Cloud Bucket Storage) untuk pengelolaan dokumen akademik institusi pendidikan.

## Fitur Utama
1. **Manajemen Bucket**: Membuat dan menghapus bucket penyimpanan (minimal 5 bucket: `bucket-akademik`, `bucket-dosen`, `bucket-materi`, `bucket-administrasi`, `bucket-arsip`).
2. **Struktur Folder**: Membuat dan menghapus folder di dalam setiap bucket.
3. **Upload & Unduh File**: Mendukung upload via tombol **Unggah file** maupun **drag & drop** (format PDF, DOCX, XLSX, JPG, maks. 4 MB per file).
4. **Pencarian File**: Mencari file berdasarkan nama/kata kunci di seluruh bucket atau bucket aktif.
5. **Mode Ganda (Cloud & Lokal)**:
   - **Mode Cloud (Supabase + Vercel)**: Menggunakan PostgreSQL dan Supabase Storage.
   - **Mode Lokal**: Otomatis aktif jika `.env` Supabase belum diisi (menyimpan di `local_data/`).

## Menjalankan Secara Lokal
```bash
npm install
npm start
```
Buka `http://localhost:3000` di browser.

## Setup Supabase (Gratis)
1. Buat project baru di [supabase.com](https://supabase.com).
2. Buka menu **SQL Editor**, lalu jalankan isi file `supabase/schema.sql`.
3. Buka menu **Project Settings -> API**, salin:
   - `Project URL` -> `SUPABASE_URL`
   - `service_role` key -> `SUPABASE_SERVICE_ROLE_KEY`

## Deploy ke Vercel (Gratis)
1. Push folder proyek ini ke repository GitHub (atau gunakan Vercel CLI).
2. Import project di [vercel.com](https://vercel.com).
3. Tambahkan Environment Variables di Vercel:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `SUPABASE_STORAGE_BUCKET` = `academic-storage`
4. Klik **Deploy**.
