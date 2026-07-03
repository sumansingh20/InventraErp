/**
 * Inventra ERP X — Document Management Module
 * Folder tree · Upload · Versioning · Preview · Share Links
 */
class DocumentsModule {
  constructor() {
    this._activeFolderId = null;
    this._activeFolder   = null;
  }

  async render(subModule, query, container) {
    return this.renderDocumentExplorer(container, query);
  }

  async renderDocumentExplorer(container, query = {}) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Document Management</h1>
          <p class="page-subtitle">Organize, version, and securely share company documents.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-outline" id="newFolderBtn"><i class="bi bi-folder-plus"></i> New Folder</button>
          <button class="btn btn-primary" id="uploadDocBtn"><i class="bi bi-upload"></i> Upload</button>
        </div>
      </div>

      <!-- Search bar -->
      <div class="card" style="margin-bottom:16px;">
        <div class="card-body" style="padding:10px 16px;">
          <div style="display:flex;align-items:center;gap:10px;">
            <i class="bi bi-search" style="color:var(--color-text-muted);"></i>
            <input type="text" id="docSearch" class="form-control" placeholder="Search documents..."
              style="border:none;background:transparent;padding:0;box-shadow:none;font-size:14px;">
          </div>
        </div>
      </div>

      <!-- Main layout -->
      <div style="display:grid;grid-template-columns:260px 1fr;gap:16px;min-height:500px;">
        <!-- Folder Tree -->
        <div class="card" style="align-self:start;">
          <div class="card-header"><span class="card-title">Folders</span></div>
          <div class="card-body p-0" id="folderTree">
            <div class="loading-state"><div class="spinner"></div></div>
          </div>
        </div>

        <!-- File List -->
        <div>
          <div class="card">
            <div class="card-header" style="justify-content:space-between;">
              <div style="display:flex;align-items:center;gap:10px;">
                <span class="card-title" id="currentFolderName">All Documents</span>
                <div id="folderBreadcrumb" style="font-size:12px;color:var(--color-text-muted);"></div>
              </div>
              <div style="display:flex;gap:8px;">
                <button class="btn-icon sm" id="gridViewBtn" title="Grid view"><i class="bi bi-grid-3x2-gap"></i></button>
                <button class="btn-icon sm" id="listViewBtn" title="List view"><i class="bi bi-list-ul"></i></button>
                <select class="form-control form-control-sm" id="docTypeFilter" style="width:130px;">
                  <option value="">All Types</option>
                  <option value="pdf">PDF</option>
                  <option value="image">Images</option>
                  <option value="spreadsheet">Spreadsheets</option>
                  <option value="document">Documents</option>
                  <option value="other">Other</option>
                </select>
              </div>
            </div>
            <div class="card-body p-0" id="fileList">
              <div class="loading-state"><div class="spinner"></div></div>
            </div>
          </div>
        </div>
      </div>

      <!-- Hidden upload input -->
      <input type="file" id="fileUploadInput" style="display:none;" multiple>
    `;

    // Wire events
    document.getElementById('newFolderBtn')?.addEventListener('click', () => this.showNewFolderModal());
    document.getElementById('uploadDocBtn')?.addEventListener('click', () => document.getElementById('fileUploadInput')?.click());
    document.getElementById('fileUploadInput')?.addEventListener('change', e => this.handleFileUpload(e.target.files));
    document.getElementById('docSearch')?.addEventListener('input',
      this._debounce(e => this.searchDocuments(e.target.value), 400));
    document.getElementById('docTypeFilter')?.addEventListener('change', () => this.loadFiles(this._activeFolderId));

    let viewMode = 'list';
    document.getElementById('gridViewBtn')?.addEventListener('click', () => { viewMode = 'grid'; this.loadFiles(this._activeFolderId, viewMode); });
    document.getElementById('listViewBtn')?.addEventListener('click', () => { viewMode = 'list'; this.loadFiles(this._activeFolderId, viewMode); });

    // Drag & drop on file area
    const fileListEl = document.getElementById('fileList');
    if (fileListEl) {
      fileListEl.addEventListener('dragover', e => { e.preventDefault(); fileListEl.style.background = 'var(--color-primary)10'; });
      fileListEl.addEventListener('dragleave', () => { fileListEl.style.background = ''; });
      fileListEl.addEventListener('drop', e => {
        e.preventDefault();
        fileListEl.style.background = '';
        this.handleFileUpload(e.dataTransfer.files);
      });
    }

    await Promise.all([this.loadFolderTree(), this.loadFiles(null)]);
  }

  // ─── FOLDER TREE ─────────────────────────────────────────────────────────────
  async loadFolderTree() {
    try {
      const res     = await window.api.get('/documents-mgmt/folders');
      const folders = res.data?.folders || [];
      const tree    = document.getElementById('folderTree');
      if (!tree) return;

      const renderFolder = (f, depth = 0) => `
        <div class="folder-item ${this._activeFolderId === f._id ? 'active' : ''}"
          style="padding:8px 12px 8px ${12 + depth * 16}px;cursor:pointer;display:flex;align-items:center;gap:8px;
            border-left:${this._activeFolderId === f._id ? '3px solid var(--color-primary)' : '3px solid transparent'};
            background:${this._activeFolderId === f._id ? 'var(--color-primary)10' : 'transparent'};"
          onclick="window.documentsModule._selectFolder('${f._id}','${f.name}')">
          <i class="bi bi-folder${this._activeFolderId === f._id ? '-fill' : ''}" style="color:${this._activeFolderId === f._id ? 'var(--color-primary)' : '#f59e0b'};font-size:14px;"></i>
          <span style="font-size:13px;font-weight:${this._activeFolderId === f._id ? '600' : '400'};flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${f.name}</span>
          ${f.documentCount ? `<span style="font-size:11px;color:var(--color-text-muted);">${f.documentCount}</span>` : ''}
        </div>
        ${(f.children || []).map(c => renderFolder(c, depth + 1)).join('')}`;

      tree.innerHTML = `
        <div class="folder-item ${!this._activeFolderId ? 'active' : ''}"
          style="padding:8px 12px;cursor:pointer;display:flex;align-items:center;gap:8px;
            border-left:${!this._activeFolderId ? '3px solid var(--color-primary)' : '3px solid transparent'};
            background:${!this._activeFolderId ? 'var(--color-primary)10' : 'transparent'};"
          onclick="window.documentsModule._selectFolder(null,'All Documents')">
          <i class="bi bi-house-fill" style="font-size:14px;color:var(--color-primary);"></i>
          <span style="font-size:13px;font-weight:${!this._activeFolderId ? '600' : '400'};">All Documents</span>
        </div>
        ${folders.map(f => renderFolder(f)).join('')}
        ${!folders.length ? '<div style="padding:16px;text-align:center;font-size:12px;color:var(--color-text-muted);">No folders yet</div>' : ''}`;
    } catch(e) {
      console.warn('Folder tree load error:', e);
    }
  }

  _selectFolder(id, name) {
    this._activeFolderId = id;
    this._activeFolder   = name;
    document.getElementById('currentFolderName').textContent = name;
    this.loadFolderTree();
    this.loadFiles(id);
  }

  // ─── FILES LIST ──────────────────────────────────────────────────────────────
  async loadFiles(folderId = null, viewMode = 'list') {
    const typeFilter = document.getElementById('docTypeFilter')?.value || '';
    const wrap = document.getElementById('fileList');
    if (!wrap) return;
    wrap.innerHTML = `<div class="loading-state"><div class="spinner"></div></div>`;

    try {
      const qs = [
        folderId ? `folder=${folderId}` : '',
        typeFilter ? `type=${typeFilter}` : '',
        'limit=100'
      ].filter(Boolean).join('&');
      const res  = await window.api.get(`/documents-mgmt/documents?${qs}`);
      const docs = res.data?.documents || [];

      if (!docs.length) {
        wrap.innerHTML = `
          <div style="padding:60px;text-align:center;color:var(--color-text-muted);">
            <i class="bi bi-file-earmark-x" style="font-size:48px;display:block;margin-bottom:16px;"></i>
            <h3 style="font-size:16px;">${folderId ? 'Empty folder' : 'No documents yet'}</h3>
            <p style="font-size:13px;">Upload files or drag & drop here.</p>
            <button class="btn btn-primary btn-sm" onclick="document.getElementById('fileUploadInput').click()">
              <i class="bi bi-upload"></i> Upload Files
            </button>
          </div>`;
        return;
      }

      if (viewMode === 'grid') {
        wrap.innerHTML = `
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:12px;padding:16px;">
            ${docs.map(d => `
              <div style="border:1px solid var(--color-border);border-radius:10px;padding:12px;text-align:center;cursor:pointer;
                background:var(--color-surface-raised);transition:transform 0.15s;"
                onmouseover="this.style.transform='translateY(-2px)'" onmouseout="this.style.transform=''"
                onclick="window.documentsModule.openDocument('${d._id}')">
                <div style="font-size:36px;margin-bottom:8px;">${this._fileIcon(d.mimeType, d.fileType)}</div>
                <div style="font-size:12px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${d.name}">${d.name}</div>
                <div style="font-size:11px;color:var(--color-text-muted);margin-top:4px;">${this._formatSize(d.fileSize)}</div>
              </div>`).join('')}
          </div>`;
      } else {
        wrap.innerHTML = `
          <div style="overflow-x:auto;">
            <table class="data-table">
              <thead><tr><th>Name</th><th>Type</th><th>Size</th><th>Uploaded By</th><th>Date</th><th>Actions</th></tr></thead>
              <tbody>
                ${docs.map(d => `<tr>
                  <td>
                    <div style="display:flex;align-items:center;gap:10px;">
                      <span style="font-size:20px;">${this._fileIcon(d.mimeType, d.fileType)}</span>
                      <div>
                        <div style="font-weight:500;cursor:pointer;color:var(--color-primary);"
                          onclick="window.documentsModule.openDocument('${d._id}')">${d.name}</div>
                        ${d.description ? `<div style="font-size:11px;color:var(--color-text-muted);">${d.description}</div>` : ''}
                      </div>
                    </div>
                  </td>
                  <td><span class="badge badge-secondary" style="font-size:10px;">${d.fileType||d.mimeType?.split('/')[1]||'file'}</span></td>
                  <td style="font-size:12px;">${this._formatSize(d.fileSize)}</td>
                  <td style="font-size:12px;">${d.createdBy?.name||'—'}</td>
                  <td style="font-size:12px;color:var(--color-text-muted);">${new Date(d.createdAt).toLocaleDateString('en-IN')}</td>
                  <td>
                    <div class="table-actions">
                      <button class="btn-icon sm" title="Download" onclick="window.documentsModule.downloadDoc('${d._id}','${d.name}')"><i class="bi bi-download"></i></button>
                      <button class="btn-icon sm" title="Share link" onclick="window.documentsModule.shareDoc('${d._id}','${d.name}')"><i class="bi bi-share"></i></button>
                      <button class="btn-icon sm" title="Versions" onclick="window.documentsModule.viewVersions('${d._id}','${d.name}')"><i class="bi bi-clock-history"></i></button>
                      <button class="btn-icon sm text-danger" title="Delete" onclick="window.documentsModule.deleteDoc('${d._id}','${d.name}')"><i class="bi bi-trash"></i></button>
                    </div>
                  </td>
                </tr>`).join('')}
              </tbody>
            </table>
          </div>`;
      }
    } catch(e) {
      wrap.innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-danger);">${e.message}</div>`;
    }
  }

  // ─── DOCUMENT ACTIONS ─────────────────────────────────────────────────────────
  async openDocument(id) {
    try {
      const res = await window.api.get(`/documents-mgmt/documents/${id}`);
      const doc = res.data?.document || res.data;

      const content = `
        <div style="display:flex;flex-direction:column;gap:12px;">
          <div style="font-size:32px;text-align:center;">${this._fileIcon(doc.mimeType, doc.fileType)}</div>
          <div style="text-align:center;">
            <div style="font-weight:700;font-size:16px;">${doc.name}</div>
            <div style="font-size:12px;color:var(--color-text-muted);">${this._formatSize(doc.fileSize)} · ${doc.fileType||'file'}</div>
          </div>
          ${doc.description ? `<div style="background:var(--color-surface-overlay);border-radius:8px;padding:10px;font-size:13px;">${doc.description}</div>` : ''}
          <table style="font-size:13px;width:100%;">
            ${[
              ['Uploaded by', doc.createdBy?.name||'—'],
              ['Upload date', new Date(doc.createdAt).toLocaleString('en-IN')],
              ['Folder', doc.folder?.name||'Root'],
              ['Version', `v${doc.currentVersion||1}`],
              ['Tags', (doc.tags||[]).join(', ')||'—'],
            ].map(([k,v]) => `<tr>
              <td style="padding:5px 0;color:var(--color-text-muted);width:120px;">${k}</td>
              <td style="padding:5px 0;">${v}</td>
            </tr>`).join('')}
          </table>
          <div style="display:flex;gap:8px;justify-content:center;margin-top:8px;">
            <button class="btn btn-primary btn-sm" onclick="window.documentsModule.downloadDoc('${doc._id}','${doc.name}')">
              <i class="bi bi-download"></i> Download
            </button>
            <button class="btn btn-outline btn-sm" onclick="window.documentsModule.shareDoc('${doc._id}','${doc.name}')">
              <i class="bi bi-share"></i> Share Link
            </button>
            <button class="btn btn-outline btn-sm" onclick="window.documentsModule.viewVersions('${doc._id}','${doc.name}')">
              <i class="bi bi-clock-history"></i> Versions
            </button>
          </div>
        </div>`;

      window.app.showModal(doc.name, content, null, 'Close');
    } catch(e) { window.app.showToast(e.message, 'danger'); }
  }

  downloadDoc(id, name) {
    const a = document.createElement('a');
    a.href = `/api/v1/documents-mgmt/documents/${id}/download`;
    a.download = name;
    a.click();
  }

  async shareDoc(id, name) {
    try {
      const res = await window.api.post(`/documents-mgmt/documents/${id}/share`, { expiresIn: 7 });
      const link = res.data?.shareLink || res.data?.url || window.location.origin + `/docs/share/${id}`;
      const content = `
        <div class="form-group">
          <label class="form-label">Share Link (expires in 7 days)</label>
          <div style="display:flex;gap:8px;">
            <input class="form-control" id="shareLinkInput" value="${link}" readonly>
            <button class="btn btn-primary btn-sm" onclick="navigator.clipboard.writeText('${link}').then(() => window.app.showToast('Copied!','success'))">
              <i class="bi bi-clipboard"></i>
            </button>
          </div>
        </div>`;
      window.app.showModal(`Share "${name}"`, content, null, 'Close');
    } catch(e) { window.app.showToast(e.message, 'danger'); }
  }

  async viewVersions(id, name) {
    try {
      const res = await window.api.get(`/documents-mgmt/documents/${id}/versions`);
      const versions = res.data?.versions || [];
      const content = versions.length
        ? `<div style="display:flex;flex-direction:column;gap:10px;">
          ${versions.map(v => `
            <div style="display:flex;align-items:center;gap:12px;padding:10px;background:var(--color-surface-overlay);border-radius:8px;">
              <div style="font-size:24px;">${this._fileIcon(v.mimeType, 'file')}</div>
              <div style="flex:1;">
                <div style="font-size:13px;font-weight:600;">Version ${v.versionNumber||'—'}</div>
                <div style="font-size:11px;color:var(--color-text-muted);">${v.uploadedBy?.name||'—'} · ${new Date(v.createdAt).toLocaleString('en-IN')}</div>
                ${v.changeNotes ? `<div style="font-size:12px;margin-top:2px;">${v.changeNotes}</div>` : ''}
              </div>
              <div style="font-size:12px;color:var(--color-text-muted);">${this._formatSize(v.fileSize)}</div>
              <a href="/api/v1/documents-mgmt/documents/${id}/versions/${v._id}/download" class="btn-icon sm" title="Download this version">
                <i class="bi bi-download"></i>
              </a>
            </div>`).join('')}
          </div>`
        : `<div style="text-align:center;padding:24px;color:var(--color-text-muted);">Only one version exists.</div>`;
      window.app.showModal(`Versions of "${name}"`, content, null, 'Close');
    } catch(e) { window.app.showToast(e.message, 'danger'); }
  }

  deleteDoc(id, name) {
    window.app.showConfirm('Delete Document', `Permanently delete "${name}"? This cannot be undone.`, async () => {
      try {
        await window.api.delete(`/documents-mgmt/documents/${id}`);
        window.app.showToast('Document deleted', 'success');
        this.loadFiles(this._activeFolderId);
      } catch(e) { window.app.showToast(e.message, 'danger'); }
    });
  }

  // ─── UPLOAD ───────────────────────────────────────────────────────────────────
  async handleFileUpload(files) {
    if (!files || !files.length) return;
    const fileArr = Array.from(files);

    // Show upload modal
    const content = `
      <div id="uploadProgress">
        <p style="font-size:13px;color:var(--color-text-muted);margin-bottom:16px;">
          Uploading ${fileArr.length} file(s) to <strong>${this._activeFolder || 'Root'}</strong>...
        </p>
        ${fileArr.map((f, i) => `
          <div style="margin-bottom:10px;">
            <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px;">
              <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:300px;">${f.name}</span>
              <span id="upStatus_${i}">Waiting...</span>
            </div>
            <div style="height:4px;border-radius:4px;background:var(--color-surface-overlay);">
              <div id="upBar_${i}" style="height:4px;border-radius:4px;background:#6366f1;width:0%;transition:width 0.3s;"></div>
            </div>
          </div>`).join('')}
      </div>`;

    window.app.showModal('Uploading Files', content, null, 'Done');

    for (let i = 0; i < fileArr.length; i++) {
      const f = fileArr[i];
      try {
        document.getElementById(`upStatus_${i}`).textContent = 'Uploading...';
        document.getElementById(`upBar_${i}`).style.width = '30%';

        const formData = new FormData();
        formData.append('file', f);
        formData.append('name', f.name);
        if (this._activeFolderId) formData.append('folder', this._activeFolderId);

        await fetch('/api/v1/documents-mgmt/documents/upload', {
          method: 'POST',
          headers: window.api.getHeaders(false), // no content-type for multipart
          body: formData
        });

        document.getElementById(`upBar_${i}`).style.width = '100%';
        document.getElementById(`upStatus_${i}`).textContent = '✅ Done';
        document.getElementById(`upBar_${i}`).style.background = '#10b981';
      } catch(e) {
        document.getElementById(`upStatus_${i}`).textContent = '❌ Failed';
        document.getElementById(`upBar_${i}`).style.background = '#ef4444';
      }
    }
    this.loadFiles(this._activeFolderId);
    // Reset file input
    document.getElementById('fileUploadInput').value = '';
  }

  // ─── NEW FOLDER MODAL ────────────────────────────────────────────────────────
  showNewFolderModal() {
    const content = `
      <form id="newFolderForm">
        <div class="form-group"><label class="form-label">Folder Name *</label>
          <input class="form-control" name="name" required placeholder="e.g. Contracts 2025" autofocus></div>
        <div class="form-group"><label class="form-label">Description</label>
          <input class="form-control" name="description" placeholder="Optional description"></div>
      </form>`;
    window.app.showModal('New Folder', content, async () => {
      const form = document.getElementById('newFolderForm');
      if (!form.checkValidity()) { form.reportValidity(); throw new Error(); }
      const data = Object.fromEntries(new FormData(form).entries());
      if (this._activeFolderId) data.parent = this._activeFolderId;
      try {
        await window.api.post('/documents-mgmt/folders', data);
        window.app.showToast('Folder created', 'success');
        this.loadFolderTree();
      } catch(e) { window.app.showToast(e.message, 'danger'); throw e; }
    });
  }

  // ─── SEARCH ───────────────────────────────────────────────────────────────────
  async searchDocuments(q) {
    if (!q || q.length < 2) { this.loadFiles(this._activeFolderId); return; }
    const wrap = document.getElementById('fileList');
    try {
      const res  = await window.api.get(`/documents-mgmt/documents?search=${encodeURIComponent(q)}&limit=50`);
      const docs = res.data?.documents || [];
      if (!docs.length) {
        wrap.innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-text-muted);">No documents match "${q}"</div>`;
        return;
      }
      wrap.innerHTML = `
        <div style="overflow-x:auto;"><table class="data-table">
          <thead><tr><th>Name</th><th>Folder</th><th>Type</th><th>Size</th><th>Date</th><th>Actions</th></tr></thead>
          <tbody>${docs.map(d => `<tr>
            <td>
              <div style="display:flex;align-items:center;gap:8px;">
                <span>${this._fileIcon(d.mimeType, d.fileType)}</span>
                <span style="font-weight:500;cursor:pointer;color:var(--color-primary);"
                  onclick="window.documentsModule.openDocument('${d._id}')">${d.name}</span>
              </div>
            </td>
            <td style="font-size:12px;color:var(--color-text-muted);">${d.folder?.name||'Root'}</td>
            <td><span class="badge badge-secondary" style="font-size:10px;">${d.fileType||'file'}</span></td>
            <td style="font-size:12px;">${this._formatSize(d.fileSize)}</td>
            <td style="font-size:12px;color:var(--color-text-muted);">${new Date(d.createdAt).toLocaleDateString('en-IN')}</td>
            <td><div class="table-actions">
              <button class="btn-icon sm" onclick="window.documentsModule.downloadDoc('${d._id}','${d.name}')"><i class="bi bi-download"></i></button>
            </div></td>
          </tr>`).join('')}
          </tbody></table></div>`;
    } catch(e) {}
  }

  // ─── HELPERS ──────────────────────────────────────────────────────────────────
  _fileIcon(mime = '', type = '') {
    const m = (mime || '').toLowerCase();
    const t = (type || '').toLowerCase();
    if (m.includes('pdf') || t === 'pdf') return '📄';
    if (m.includes('image')) return '🖼️';
    if (m.includes('video')) return '🎬';
    if (m.includes('audio')) return '🎵';
    if (m.includes('zip') || m.includes('compress')) return '📦';
    if (m.includes('spreadsheet') || m.includes('excel') || t === 'xlsx') return '📊';
    if (m.includes('presentation') || t === 'pptx') return '📺';
    if (m.includes('word') || t === 'docx') return '📝';
    if (m.includes('text') || t === 'txt') return '📃';
    return '📁';
  }

  _formatSize(bytes) {
    if (!bytes) return '—';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    if (bytes < 1024 * 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + ' MB';
    return (bytes / 1024 / 1024 / 1024).toFixed(1) + ' GB';
  }

  _debounce(fn, delay) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), delay); }; }
}

window.DocumentsModule = DocumentsModule;
window.documentsModule = new DocumentsModule();
