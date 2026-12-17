require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { getStore } = require('../src/services/storageService');

const SAMPLE_DIR = path.join(process.cwd(), 'sample_files');

// Minimal valid PDF buffer
function createSamplePdf(title) {
  const content = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 400 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj
4 0 obj << /Length 68 >> stream
BT /F1 12 Tf 20 150 Td (${title}) Tj ET
endstream endobj
5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
xref
0 6
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000241 00000 n 
0000000359 00000 n 
trailer << /Size 6 /Root 1 0 R >>
startxref
427
%%EOF`;
  return Buffer.from(content, 'utf8');
}

// Minimal valid 1x1 JPEG buffer
const MINIMAL_JPG = Buffer.from(
  'ffd8ffe000104a46494600010101004800480000ffdb004300030202030202030303030403030405' +
    '0805050404050a070706080c0a0c0c0b0a0b0b0d0e12100d0e110e0b0b1016101113141515150c0f' +
    '171816141812141514ffc0000b080001000101011100ffc400140001000000000000000000000000' +
    '00000009ffc40014100100000000000000000000000000000000ffda0008010100003f00d2cf20ffd9',
  'hex'
);

// Minimal text-backed placeholder for DOCX/XLSX (accepted by extension & MIME)
function createSampleDocBuffer(label) {
  return Buffer.from(`Dokumen Contoh Akademik: ${label}\nUniversitas Pamulang - Cloud Computing`, 'utf8');
}

const SEED_PLAN = [
  {
    name: 'bucket-akademik',
    description: 'Penyimpanan data mahasiswa',
    folders: ['Data_Mahasiswa', 'Data_Nilai', 'Kartu_Rencana_Studi', 'Transkrip_Nilai'],
    files: [
      { folder: 'Data_Mahasiswa', name: 'Daftar_Mahasiswa_SI_2026.xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', type: 'xlsx' },
      { folder: 'Kartu_Rencana_Studi', name: 'KRS_Semester_5_Gasal.pdf', mime: 'application/pdf', type: 'pdf' },
      { folder: 'Transkrip_Nilai', name: 'Transkrip_Nilai_Akademik.pdf', mime: 'application/pdf', type: 'pdf' },
    ],
  },
  {
    name: 'bucket-dosen',
    description: 'Penyimpanan data dosen',
    folders: ['Data_Dosen', 'RPS', 'Materi_Pengajaran'],
    files: [
      { folder: 'Data_Dosen', name: 'Profil_Dosen_Pengampu.docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', type: 'docx' },
      { folder: 'RPS', name: 'RPS_Cloud_Computing_SI.pdf', mime: 'application/pdf', type: 'pdf' },
      { folder: 'Materi_Pengajaran', name: 'Panduan_Praktikum_Cloud.docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', type: 'docx' },
    ],
  },
  {
    name: 'bucket-materi',
    description: 'Penyimpanan materi perkuliahan',
    folders: ['Pertemuan_1_7', 'Pertemuan_8_14', 'Modul_Praktikum'],
    files: [
      { folder: 'Pertemuan_1_7', name: 'Materi_Pengantar_Cloud.pdf', mime: 'application/pdf', type: 'pdf' },
      { folder: 'Pertemuan_8_14', name: 'Arsitektur_Bucket_Storage.pdf', mime: 'application/pdf', type: 'pdf' },
      { folder: 'Modul_Praktikum', name: 'Diagram_Cloud_Storage.jpg', mime: 'image/jpeg', type: 'jpg' },
    ],
  },
  {
    name: 'bucket-administrasi',
    description: 'Dokumen administrasi',
    folders: ['Surat_Tugas', 'SK_Mengajar', 'Jadwal_Kuliah'],
    files: [
      { folder: 'Surat_Tugas', name: 'Surat_Tugas_UAS_2026.pdf', mime: 'application/pdf', type: 'pdf' },
      { folder: 'SK_Mengajar', name: 'SK_Mengajar_Semester_Gasal.docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', type: 'docx' },
      { folder: 'Jadwal_Kuliah', name: 'Jadwal_Perkuliahan_SI_S1.xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', type: 'xlsx' },
    ],
  },
  {
    name: 'bucket-arsip',
    description: 'Penyimpanan arsip akademik',
    folders: ['Arsip_2024', 'Arsip_2025', 'Arsip_2026'],
    files: [
      { folder: 'Arsip_2024', name: 'Rekap_Kelulusan_2024.xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', type: 'xlsx' },
      { folder: 'Arsip_2025', name: 'Berita_Acara_Ujian_2025.pdf', mime: 'application/pdf', type: 'pdf' },
      { folder: 'Arsip_2026', name: 'Foto_Kegiatan_Akademik_2026.jpg', mime: 'image/jpeg', type: 'jpg' },
    ],
  },
];

function buildBuffer(fileSpec) {
  if (fileSpec.type === 'pdf') return createSamplePdf(fileSpec.name);
  if (fileSpec.type === 'jpg') return MINIMAL_JPG;
  return createSampleDocBuffer(fileSpec.name);
}

async function run() {
  const store = getStore();
  console.log('Menjalankan seed pada mode:', store.mode);
  if (!fs.existsSync(SAMPLE_DIR)) fs.mkdirSync(SAMPLE_DIR, { recursive: true });

  const existing = await store.listBuckets();
  const bucketByName = new Map(existing.buckets.map((b) => [b.name, b]));

  for (const spec of SEED_PLAN) {
    let bucket = bucketByName.get(spec.name);
    if (!bucket) {
      bucket = await store.createBucket(spec.name, spec.description);
      console.log('Created bucket:', bucket.name);
    } else {
      console.log('Bucket exists:', bucket.name);
    }

    const contents = await store.getBucketContents(bucket.id, null);
    const folderByName = new Map(contents.folders.map((f) => [f.name, f]));

    for (const folderName of spec.folders) {
      if (!folderByName.has(folderName)) {
        const createdFolder = await store.createFolder(bucket.id, folderName, null);
        folderByName.set(folderName, createdFolder);
        console.log(`  + Folder: ${spec.name}/${folderName}`);
      }
    }

    for (const fileSpec of spec.files) {
      const targetFolder = folderByName.get(fileSpec.folder);
      const buffer = buildBuffer(fileSpec);

      // Simpan juga salinan lokal di sample_files/ untuk uji drag & drop
      fs.writeFileSync(path.join(SAMPLE_DIR, fileSpec.name), buffer);

      const folderContents = await store.getBucketContents(bucket.id, targetFolder.id);
      const alreadyUploaded = folderContents.files.some((f) => f.name === fileSpec.name);
      if (!alreadyUploaded) {
        await store.uploadFile({
          bucketId: bucket.id,
          folderId: targetFolder.id,
          originalName: fileSpec.name,
          mimeType: fileSpec.mime,
          buffer,
        });
        console.log(`    -> Uploaded: ${spec.name}/${fileSpec.folder}/${fileSpec.name}`);
      }
    }
  }

  const searchCheck = await store.searchFiles('Cloud');
  console.log(`\nUji pencarian kata kunci "Cloud": ditemukan ${searchCheck.length} file.`);
  console.log('Seed selesai!');
}

run().catch((err) => {
  console.error('Seed gagal:', err);
  process.exit(1);
});
