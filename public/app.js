const state = {
  buckets: [],
  totalUsedBytes: 0,
  activeBucketId: null,
  currentFolderId: null,
  breadcrumbs: [],
  folders: [],
  files: [],
  searchQuery: '',
  searchResults: null,
};

const el = {
  storageModeBadge: document.getElementById('storageModeBadge'),
  bucketList: document.getElementById('bucketList'),
  totalUsageText: document.getElementById('totalUsageText'),
  activeBucketTitle: document.getElementById('activeBucketTitle'),
  breadcrumbs: document.getElementById('breadcrumbs'),
  searchInput: document.getElementById('searchInput'),
  searchScope: document.getElementById('searchScope'),
  btnOpenCreateBucket: document.getElementById('btnOpenCreateBucket'),
  btnNewFolder: document.getElementById('btnNewFolder'),
  btnUploadFile: document.getElementById('btnUploadFile'),
  btnDeleteBucket: document.getElementById('btnDeleteBucket'),
  fileInput: document.getElementById('fileInput'),
  dropzone: document.getElementById('dropzone'),
  dropzoneText: document.getElementById('dropzoneText'),
  contentArea: document.getElementById('contentArea'),
  modalCreateBucket: document.getElementById('modalCreateBucket'),
  formCreateBucket: document.getElementById('formCreateBucket'),
  inputBucketName: document.getElementById('inputBucketName'),
  inputBucketDesc: document.getElementById('inputBucketDesc'),
  modalCreateFolder: document.getElementById('modalCreateFolder'),
  formCreateFolder: document.getElementById('formCreateFolder'),
  inputFolderName: document.getElementById('inputFolderName'),
  toastContainer: document.getElementById('toastContainer'),
};

function formatBytes(bytes) {
  const num = Number(bytes || 0);
  if (num === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(num) / Math.log(1024)), units.length - 1);
  const val = num / Math.pow(1024, i);
  return `${val % 1 === 0 ? val : val.toFixed(1)} ${units[i]}`;
}

function formatDate(iso) {
  if (!iso) return '-';
  return new Date(iso).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function getFileExt(name) {
  const idx = name.lastIndexOf('.');
  return idx !== -1 ? name.slice(idx + 1).toLowerCase() : 'file';
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(message, isError = false) {
  const toast = document.createElement('div');
  toast.className = `toast ${isError ? 'error' : ''}`;
  toast.textContent = message;
  el.toastContainer.appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}

async function apiFetch(url, options = {}) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Permintaan gagal (${res.status})`);
  }
  return data;
}

async function loadHealth() {
  try {
    const data = await apiFetch('/api/health');
    el.storageModeBadge.textContent = data.mode === 'supabase' ? 'Cloud' : 'Lokal';
    el.storageModeBadge.title =
      data.mode === 'supabase'
        ? 'Terhubung ke Supabase PostgreSQL & Cloud Storage'
        : 'Mode penyimpanan lokal (untuk pengujian)';
  } catch {
    el.storageModeBadge.textContent = 'Offline';
  }
}

async function loadBuckets(preserveSelection = true) {
  const data = await apiFetch('/api/buckets');
  state.buckets = data.buckets || [];
  state.totalUsedBytes = data.total_used_bytes || 0;

  if (!preserveSelection || !state.buckets.some((b) => b.id === state.activeBucketId)) {
    state.activeBucketId = state.buckets[0]?.id || null;
    state.currentFolderId = null;
  }

  renderSidebar();
  if (state.activeBucketId) {
    await loadContents();
  } else {
    state.folders = [];
    state.files = [];
    state.breadcrumbs = [];
    renderMain();
  }
}

async function loadContents() {
  if (!state.activeBucketId) return;
  const params = new URLSearchParams();
  if (state.currentFolderId) params.set('folderId', state.currentFolderId);
  const data = await apiFetch(
    `/api/buckets/${state.activeBucketId}/contents?${params.toString()}`
  );
  state.folders = data.folders || [];
  state.files = data.files || [];
  state.breadcrumbs = data.breadcrumbs || [];
  renderMain();
}

function renderSidebar() {
  el.bucketList.innerHTML = '';
  if (state.buckets.length === 0) {
    el.bucketList.innerHTML =
      '<div style="padding:12px;color:#64748b;font-size:13px;">Belum ada bucket.</div>';
  } else {
    for (const bucket of state.buckets) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `bucket-item ${bucket.id === state.activeBucketId ? 'active' : ''}`;
      btn.innerHTML = `
        <span>${escapeHtml(bucket.name)}</span>
        <span class="bucket-count">${bucket.item_count}</span>
      `;
      btn.addEventListener('click', async () => {
        state.activeBucketId = bucket.id;
        state.currentFolderId = null;
        state.searchQuery = '';
        state.searchResults = null;
        el.searchInput.value = '';
        renderSidebar();
        await loadContents();
      });
      el.bucketList.appendChild(btn);
    }
  }

  el.totalUsageText.textContent = `Total terpakai: ${formatBytes(state.totalUsedBytes)} di ${state.buckets.length} bucket`;
}

function renderBreadcrumbs(activeBucket) {
  el.breadcrumbs.innerHTML = '';
  if (!activeBucket) return;

  const rootBtn = document.createElement('button');
  rootBtn.type = 'button';
  rootBtn.className = 'crumb-btn';
  rootBtn.textContent = activeBucket.name;
  rootBtn.addEventListener('click', async () => {
    state.currentFolderId = null;
    await loadContents();
  });
  el.breadcrumbs.appendChild(rootBtn);

  for (const crumb of state.breadcrumbs) {
    const sep = document.createElement('span');
    sep.textContent = '/';
    el.breadcrumbs.appendChild(sep);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'crumb-btn';
    btn.textContent = crumb.name;
    btn.addEventListener('click', async () => {
      state.currentFolderId = crumb.id;
      await loadContents();
    });
    el.breadcrumbs.appendChild(btn);
  }
}

function renderMain() {
  const activeBucket = state.buckets.find((b) => b.id === state.activeBucketId) || null;
  const hasBucket = Boolean(activeBucket);

  el.btnNewFolder.disabled = !hasBucket;
  el.btnUploadFile.disabled = !hasBucket;
  el.btnDeleteBucket.disabled = !hasBucket;

  if (!hasBucket) {
    el.activeBucketTitle.textContent = 'Pilih atau buat bucket';
    el.breadcrumbs.innerHTML = '';
    el.dropzoneText.textContent = 'Pilih bucket terlebih dahulu untuk mengunggah file.';
    el.contentArea.innerHTML =
      '<div class="empty-state">Belum ada bucket. Klik <strong>Buat bucket</strong> di sebelah kiri untuk memulai.</div>';
    return;
  }

  el.activeBucketTitle.textContent = activeBucket.name;
  renderBreadcrumbs(activeBucket);

  const pathSuffix = state.breadcrumbs.map((b) => b.name).join('/');
  const displayTarget = pathSuffix ? `${activeBucket.name}/${pathSuffix}/` : `${activeBucket.name}/`;
  el.dropzoneText.textContent = `Seret file ke sini untuk mengunggah ke ${displayTarget}`;

  if (state.searchResults !== null) {
    renderSearchResults();
    return;
  }

  if (state.folders.length === 0 && state.files.length === 0) {
    el.contentArea.innerHTML =
      '<div class="empty-state">Folder ini kosong. Unggah file atau buat folder baru.</div>';
    return;
  }

  const rows = [];
  for (const folder of state.folders) {
    rows.push(`
      <tr>
        <td>
          <div class="item-name-cell">
            <span class="badge-type badge-folder">FOLDER</span>
            <button type="button" class="item-link" data-open-folder="${folder.id}">
              ${escapeHtml(folder.name)}
            </button>
          </div>
        </td>
        <td>-</td>
        <td>${formatDate(folder.created_at)}</td>
        <td>
          <div class="row-actions">
            <button type="button" class="btn btn-outline btn-sm" data-open-folder="${folder.id}">Buka</button>
            <button type="button" class="btn btn-danger btn-sm" data-delete-folder="${folder.id}" data-name="${escapeHtml(folder.name)}">Hapus</button>
          </div>
        </td>
      </tr>
    `);
  }

  for (const file of state.files) {
    const ext = getFileExt(file.name);
    rows.push(`
      <tr>
        <td>
          <div class="item-name-cell">
            <span class="badge-type badge-${ext}">${escapeHtml(ext)}</span>
            <span>${escapeHtml(file.name)}</span>
          </div>
        </td>
        <td>${formatBytes(file.size_bytes)}</td>
        <td>${formatDate(file.created_at)}</td>
        <td>
          <div class="row-actions">
            <a class="btn btn-outline btn-sm" href="/api/files/${file.id}/download" target="_blank" rel="noopener">Unduh</a>
            <button type="button" class="btn btn-danger btn-sm" data-delete-file="${file.id}" data-name="${escapeHtml(file.name)}">Hapus</button>
          </div>
        </td>
      </tr>
    `);
  }

  el.contentArea.innerHTML = `
    <table class="items-table">
      <thead>
        <tr>
          <th>Nama</th>
          <th>Ukuran</th>
          <th>Tanggal Unggah</th>
          <th style="text-align:right">Aksi</th>
        </tr>
      </thead>
      <tbody>${rows.join('')}</tbody>
    </table>
  `;
}

function renderSearchResults() {
  const results = state.searchResults || [];
  const header = `
    <div class="search-banner">
      <span>Hasil pencarian untuk <strong>"${escapeHtml(state.searchQuery)}"</strong>: ditemukan ${results.length} file</span>
      <button type="button" class="btn btn-outline btn-sm" id="btnClearSearch">Tutup Pencarian</button>
    </div>
  `;

  if (results.length === 0) {
    el.contentArea.innerHTML = `${header}<div class="empty-state">Tidak ada file yang cocok dengan kata kunci tersebut.</div>`;
    return;
  }

  const rows = results
    .map((file) => {
      const ext = getFileExt(file.name);
      return `
        <tr>
          <td>
            <div class="item-name-cell">
              <span class="badge-type badge-${ext}">${escapeHtml(ext)}</span>
              <span>${escapeHtml(file.name)}</span>
            </div>
          </td>
          <td><span class="path-pill">${escapeHtml(file.folder_path)}</span></td>
          <td>${formatBytes(file.size_bytes)}</td>
          <td>
            <div class="row-actions">
              <a class="btn btn-outline btn-sm" href="/api/files/${file.id}/download" target="_blank" rel="noopener">Unduh</a>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  el.contentArea.innerHTML = `
    ${header}
    <table class="items-table">
      <thead>
        <tr>
          <th>Nama File</th>
          <th>Lokasi Bucket / Folder</th>
          <th>Ukuran</th>
          <th style="text-align:right">Aksi</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;
}

async function handleUploadFiles(fileList) {
  if (!state.activeBucketId || !fileList || fileList.length === 0) return;
  const formData = new FormData();
  if (state.currentFolderId) {
    formData.append('folderId', state.currentFolderId);
  }
  for (const file of fileList) {
    formData.append('files', file);
  }

  try {
    el.dropzoneText.textContent = 'Mengunggah file...';
    const res = await apiFetch(`/api/buckets/${state.activeBucketId}/files`, {
      method: 'POST',
      body: formData,
    });
    showToast(`${res.uploaded.length} file berhasil diunggah.`);
    await loadBuckets(true);
  } catch (err) {
    showToast(err.message, true);
    renderMain();
  } finally {
    el.fileInput.value = '';
  }
}

let searchTimer = null;
async function performSearch() {
  const q = el.searchInput.value.trim();
  state.searchQuery = q;
  if (!q) {
    state.searchResults = null;
    renderMain();
    return;
  }
  const params = new URLSearchParams({ q });
  if (el.searchScope.value === 'current' && state.activeBucketId) {
    params.set('bucketId', state.activeBucketId);
  }
  try {
    const data = await apiFetch(`/api/search?${params.toString()}`);
    state.searchResults = data.results || [];
    renderMain();
  } catch (err) {
    showToast(err.message, true);
  }
}

// Event Listeners
el.btnOpenCreateBucket.addEventListener('click', () => {
  el.formCreateBucket.reset();
  el.modalCreateBucket.showModal();
  el.inputBucketName.focus();
});

el.btnNewFolder.addEventListener('click', () => {
  el.formCreateFolder.reset();
  el.modalCreateFolder.showModal();
  el.inputFolderName.focus();
});

document.querySelectorAll('[data-close-modal]').forEach((btn) => {
  btn.addEventListener('click', () => {
    btn.closest('dialog')?.close();
  });
});

el.formCreateBucket.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const created = await apiFetch('/api/buckets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: el.inputBucketName.value.trim().toLowerCase(),
        description: el.inputBucketDesc.value.trim(),
      }),
    });
    el.modalCreateBucket.close();
    state.activeBucketId = created.id;
    state.currentFolderId = null;
    showToast(`Bucket "${created.name}" berhasil dibuat.`);
    await loadBuckets(true);
  } catch (err) {
    showToast(err.message, true);
  }
});

el.formCreateFolder.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!state.activeBucketId) return;
  try {
    const created = await apiFetch(`/api/buckets/${state.activeBucketId}/folders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: el.inputFolderName.value.trim(),
        parentId: state.currentFolderId,
      }),
    });
    el.modalCreateFolder.close();
    showToast(`Folder "${created.name}" berhasil dibuat.`);
    await loadBuckets(true);
  } catch (err) {
    showToast(err.message, true);
  }
});

el.btnDeleteBucket.addEventListener('click', async () => {
  const bucket = state.buckets.find((b) => b.id === state.activeBucketId);
  if (!bucket) return;
  if (!confirm(`Hapus bucket "${bucket.name}" beserta seluruh folder dan filenya?`)) return;
  try {
    await apiFetch(`/api/buckets/${bucket.id}`, { method: 'DELETE' });
    showToast(`Bucket "${bucket.name}" telah dihapus.`);
    await loadBuckets(false);
  } catch (err) {
    showToast(err.message, true);
  }
});

el.btnUploadFile.addEventListener('click', () => {
  if (state.activeBucketId) el.fileInput.click();
});

el.dropzone.addEventListener('click', () => {
  if (state.activeBucketId) el.fileInput.click();
});

el.fileInput.addEventListener('change', (e) => {
  handleUploadFiles(e.target.files);
});

el.dropzone.addEventListener('dragover', (e) => {
  e.preventDefault();
  if (state.activeBucketId) el.dropzone.classList.add('drag-over');
});

el.dropzone.addEventListener('dragleave', () => {
  el.dropzone.classList.remove('drag-over');
});

el.dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  el.dropzone.classList.remove('drag-over');
  if (state.activeBucketId && e.dataTransfer?.files?.length) {
    handleUploadFiles(e.dataTransfer.files);
  }
});

el.searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(performSearch, 250);
});

el.searchScope.addEventListener('change', performSearch);

el.contentArea.addEventListener('click', async (e) => {
  const openBtn = e.target.closest('[data-open-folder]');
  if (openBtn) {
    state.currentFolderId = openBtn.getAttribute('data-open-folder');
    await loadContents();
    return;
  }

  const delFolderBtn = e.target.closest('[data-delete-folder]');
  if (delFolderBtn) {
    const id = delFolderBtn.getAttribute('data-delete-folder');
    const name = delFolderBtn.getAttribute('data-name');
    if (!confirm(`Hapus folder "${name}" beserta isinya?`)) return;
    try {
      await apiFetch(`/api/folders/${id}`, { method: 'DELETE' });
      showToast(`Folder "${name}" dihapus.`);
      await loadBuckets(true);
    } catch (err) {
      showToast(err.message, true);
    }
    return;
  }

  const delFileBtn = e.target.closest('[data-delete-file]');
  if (delFileBtn) {
    const id = delFileBtn.getAttribute('data-delete-file');
    const name = delFileBtn.getAttribute('data-name');
    if (!confirm(`Hapus file "${name}"?`)) return;
    try {
      await apiFetch(`/api/files/${id}`, { method: 'DELETE' });
      showToast(`File "${name}" dihapus.`);
      await loadBuckets(true);
    } catch (err) {
      showToast(err.message, true);
    }
    return;
  }

  if (e.target.id === 'btnClearSearch') {
    el.searchInput.value = '';
    state.searchQuery = '';
    state.searchResults = null;
    renderMain();
  }
});

// Init
loadHealth();
loadBuckets(false);
