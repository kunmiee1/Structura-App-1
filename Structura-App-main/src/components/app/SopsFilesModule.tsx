import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  CloudUpload,
  Download,
  Eye,
  Folder,
  FolderLock,
  HardDrive,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import {
  MAX_UPLOAD_BYTES,
  downloadWorkspaceFile,
  formatBytes,
  getFileLink,
  previewKind,
  uploadWorkspaceFile,
} from '../../lib/fileUpload';
import { FilePreviewModal } from './FilePreview';
import type { Client, Project, SopDocument, WorkspaceFile } from '../../types/database';
import {
  OptionPills,
  SegmentedTabs,
  SlideOverDrawer,
  StatusText,
  ToggleSwitch,
} from '../ui/StructuraMark';

const FILE_ROW_THEMES = [
  {
    row: 'bg-[#EEF8F2] hover:bg-[#E2F3E9] dark:bg-[#13251C] dark:hover:bg-[#193024] border border-[#CFE8D9] dark:border-[#244735]',
    ring: 'ring-[#1D7A4E]/40',
    iconBox: 'bg-white/85 text-[#1D7A4E] dark:bg-[#1D3C2C] dark:text-[#7CE0AD]',
    title: 'text-[#14472F] dark:text-[#A4EBC6]',
    size: 'text-[#1D7A4E] dark:text-[#7CE0AD]',
    capsule: 'bg-white/80 text-[#1D7A4E] dark:bg-[#1D3C2C] dark:text-[#7CE0AD]',
  },
  {
    row: 'bg-[#FEF4E8] hover:bg-[#FCEAD4] dark:bg-[#291B11] dark:hover:bg-[#332216] border border-[#F3DAC0] dark:border-[#4D321E]',
    ring: 'ring-[#C26318]/40',
    iconBox: 'bg-white/85 text-[#B86117] dark:bg-[#3E2716] dark:text-[#F5B97C]',
    title: 'text-[#7A3B0E] dark:text-[#F8C894]',
    size: 'text-[#B86117] dark:text-[#F5B97C]',
    capsule: 'bg-white/80 text-[#B86117] dark:bg-[#3E2716] dark:text-[#F5B97C]',
  },
  {
    row: 'bg-[#F4F0FD] hover:bg-[#EAE3FA] dark:bg-[#1F1532] dark:hover:bg-[#281B40] border border-[#DFD5F6] dark:border-[#3C2A5D]',
    ring: 'ring-[#6842B5]/40',
    iconBox: 'bg-white/85 text-[#6842B5] dark:bg-[#312152] dark:text-[#CBB5F7]',
    title: 'text-[#3D2275] dark:text-[#D5C2FB]',
    size: 'text-[#6842B5] dark:text-[#CBB5F7]',
    capsule: 'bg-white/80 text-[#6842B5] dark:bg-[#312152] dark:text-[#CBB5F7]',
  },
  {
    row: 'bg-[#FDF0F3] hover:bg-[#F9E3E9] dark:bg-[#2D121D] dark:hover:bg-[#381725] border border-[#F1D0DA] dark:border-[#532236]',
    ring: 'ring-[#A5264F]/40',
    iconBox: 'bg-white/85 text-[#9E244D] dark:bg-[#431A2A] dark:text-[#F4B4C8]',
    title: 'text-[#6F1634] dark:text-[#F7BDD0]',
    size: 'text-[#9E244D] dark:text-[#F4B4C8]',
    capsule: 'bg-white/80 text-[#9E244D] dark:bg-[#431A2A] dark:text-[#F4B4C8]',
  },
];

const SOP_CARD_TINTS = ['section-lavender', 'section-sage', 'section-apricot', 'section-rose'];

export function SopsModule() {
  const { session, can } = useAuth();
  const wsId = session?.activeWorkspace.id;

  const [sops, setSops] = useState<SopDocument[]>([]);
  const [selected, setSelected] = useState<SopDocument | null>(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [editing, setEditing] = useState<Partial<SopDocument> | null>(null);

  const load = async () => {
    if (!wsId) return;
    const data = await apiRequest<{ sops: SopDocument[] }>('/api/sops', {}, wsId);
    setSops(data.sops);
    setSelected((prev) => (prev ? data.sops.find((s) => s.id === prev.id) || null : null));
  };

  useEffect(() => {
    void load();
  }, [wsId]);

  const categories = Array.from(new Set(sops.map((s) => s.category)));
  const filtered = sops.filter((s) => {
    const matchText =
      s.title.toLowerCase().includes(search.toLowerCase()) ||
      s.content.toLowerCase().includes(search.toLowerCase());
    const matchCat = categoryFilter === 'all' || s.category === categoryFilter;
    return matchText && matchCat;
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsId || !editing) return;
    if (editing.id) {
      const res = await apiRequest<{ sop: SopDocument }>(
        `/api/sops/${editing.id}`,
        { method: 'PATCH', body: JSON.stringify(editing) },
        wsId
      );
      setSelected(res.sop);
    } else {
      const res = await apiRequest<{ sop: SopDocument }>(
        '/api/sops',
        { method: 'POST', body: JSON.stringify(editing) },
        wsId
      );
      setSelected(res.sop);
    }
    setEditing(null);
    await load();
  };

  const handleDelete = async (id: string) => {
    if (!wsId) return;
    await apiRequest(`/api/sops/${id}`, { method: 'DELETE' }, wsId);
    if (selected?.id === id) setSelected(null);
    await load();
  };

  const publishedCount = sops.filter((s) => s.status === 'published').length;
  const clientVisibleCount = sops.filter((s) => s.visibility === 'client').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#1F0A12] dark:text-[#F8EFF2]">
            SOPs &amp; Playbooks
          </h1>
          <p className="text-sm text-[#70555E] dark:text-[#C2A4AE] mt-0.5 tabular-nums">
            {sops.length} playbooks · {publishedCount} published · {clientVisibleCount} shared
          </p>
        </div>
        {can('sops.write') && (
          <button
            type="button"
            onClick={() =>
              setEditing({
                title: '',
                category: 'Operations',
                status: 'draft',
                visibility: 'internal',
                content: '# Standard Operating Procedure\n\n## Objective\n',
              })
            }
            className="px-4 py-2 text-xs sm:text-sm font-semibold btn-ink rounded-full inline-flex items-center gap-1.5 self-start whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>New Playbook</span>
          </button>
        )}
      </div>

      {/* Filter Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative sm:w-72">
          <Search className="w-4 h-4 text-[#8F747D] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search playbooks..."
            className="w-full pl-10 pr-4 py-2 text-sm rounded-full input-surface"
          />
        </div>
        <SegmentedTabs
          value={categoryFilter}
          onChange={setCategoryFilter}
          size="xs"
          items={[
            { value: 'all', label: 'All', tone: 'lavender' },
            ...categories.map((c, idx) => ({
              value: c,
              label: c,
              tone: (['sage', 'sand', 'rose', 'lavender'] as const)[idx % 4],
            })),
          ]}
        />
      </div>

      {/* Spacious Playbook Cards — Click to open reader/editor */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {filtered.map((s, idx) => {
          const tint = SOP_CARD_TINTS[idx % SOP_CARD_TINTS.length];
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setSelected(s)}
              className={`${tint} p-6 text-left flex flex-col justify-between gap-5 hover:-translate-y-0.5 hover:shadow-[0_14px_28px_rgba(46,11,24,0.07)] transition-all min-h-[176px]`}
            >
              <div className="flex items-start justify-between gap-3 w-full">
                <span className="w-10 h-10 rounded-2xl bg-white/85 dark:bg-black/25 text-[#2E0B18] dark:text-[#F8EFF2] flex items-center justify-center shrink-0">
                  <BookOpen className="w-5 h-5" />
                </span>
                <StatusText
                  label={s.status}
                  tone={s.status === 'published' ? 'success' : 'warning'}
                />
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[#70555E] dark:text-[#C2A4AE]">
                  {s.category} · <span className="capitalize">{s.visibility}</span>
                </p>
                <h3 className="text-base sm:text-lg font-semibold text-[#2E0B18] dark:text-[#F8EFF2] leading-snug">
                  {s.title}
                </h3>
                <p className="text-xs text-[#7E636C] dark:text-[#C2A4AE] font-mono tabular-nums pt-1">
                  Updated {s.updatedAt.slice(0, 10)}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Click-to-Read SOP SlideOverDrawer */}
      <SlideOverDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.title || 'Playbook'}
        subtitle={
          selected
            ? `${selected.category} · ${selected.visibility} · Updated ${selected.updatedAt.slice(0, 10)}`
            : ''
        }
        icon={BookOpen}
        tone="lavender"
        maxWidth="sm:max-w-2xl"
        footer={
          selected && can('sops.write') ? (
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => void handleDelete(selected.id)}
                className="px-4 py-2 text-xs sm:text-sm font-semibold text-[#B42348] hover:bg-[#FDF0F3] dark:hover:bg-[#3A1624] rounded-full inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = selected;
                  setSelected(null);
                  setEditing(target);
                }}
                className="px-5 py-2 text-xs sm:text-sm font-semibold btn-ink rounded-full inline-flex items-center gap-1.5"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit Playbook</span>
              </button>
            </div>
          ) : undefined
        }
      >
        {selected && (
          <pre className="whitespace-pre-wrap font-sans text-sm sm:text-base text-[#3F1625] dark:text-[#EFE2E6] leading-relaxed">
            {selected.content}
          </pre>
        )}
      </SlideOverDrawer>

      {/* Author / Edit SOP Drawer */}
      <SlideOverDrawer
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'Edit Playbook' : 'New Playbook'}
        subtitle="Repeatable internal or client workflow"
        icon={BookOpen}
        tone="lavender"
        maxWidth="sm:max-w-xl"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="px-4 py-2 text-sm font-medium bento-soft rounded-full"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="sop-editor-form"
              className="px-5 py-2 text-sm font-semibold btn-ink rounded-full"
            >
              Save Playbook
            </button>
          </div>
        }
      >
        {editing && (
          <form id="sop-editor-form" onSubmit={handleSave} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
                Title
              </label>
              <input
                required
                value={editing.title || ''}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                placeholder="e.g. Client Kickoff Checklist"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                  Category
                </label>
                <div className="flex flex-wrap gap-1">
                  {['Operations', 'Onboarding', 'Compliance', 'Delivery'].map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setEditing({ ...editing, category: cat })}
                      className={`px-2 py-0.5 text-[11px] font-semibold rounded-full transition-colors ${
                        editing.category === cat
                          ? 'bg-[#F8EBEE] text-[#8F2246] dark:bg-[#351422] dark:text-[#D6B08A]'
                          : 'text-[#70555E] dark:text-[#C2A4AE] hover:underline'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>
              <input
                value={editing.category || ''}
                onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
                  Status
                </label>
                <OptionPills
                  value={(editing.status || 'draft') as 'draft' | 'published'}
                  onChange={(status) => setEditing({ ...editing, status })}
                  columns={2}
                  items={[
                    { value: 'draft', label: 'Draft', tone: 'sand' },
                    { value: 'published', label: 'Published', tone: 'sage' },
                  ]}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
                  Visibility
                </label>
                <OptionPills
                  value={(editing.visibility || 'internal') as 'internal' | 'client'}
                  onChange={(visibility) => setEditing({ ...editing, visibility })}
                  columns={2}
                  items={[
                    { value: 'internal', label: 'Internal', tone: 'lavender' },
                    { value: 'client', label: 'Client Portal', tone: 'sky' },
                  ]}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
                Content
              </label>
              <textarea
                rows={10}
                value={editing.content || ''}
                onChange={(e) => setEditing({ ...editing, content: e.target.value })}
                className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-xl input-surface font-mono"
              />
            </div>
          </form>
        )}
      </SlideOverDrawer>
    </div>
  );
}

/** Small inline thumbnail for images; a click opens the full viewer. */
function FileThumb({ file, onOpen }: { file: WorkspaceFile; onOpen: () => void }) {
  const { session } = useAuth();
  const wsId = session?.activeWorkspace.id;
  const [src, setSrc] = useState('');
  const isImage = previewKind(file.mimeType, file.name) === 'image' && Boolean(file.storagePath);

  useEffect(() => {
    setSrc('');
    if (!isImage || !wsId) return;
    let cancelled = false;
    let url = '';
    getFileLink(file.id, wsId)
      .then((link) => fetch(link.url, { credentials: link.url.startsWith('/') ? 'include' : 'omit' }))
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error('load failed'))))
      .then((b) => {
        if (cancelled) return;
        url = URL.createObjectURL(b);
        setSrc(url);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file.id, isImage, wsId]);

  if (!isImage) return null;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="block w-full rounded-2xl overflow-hidden bg-[#F7F7FA] dark:bg-[#2C121C] aspect-video"
      aria-label={`Open ${file.name}`}
    >
      {src ? (
        <img src={src} alt={file.name} className="w-full h-full object-cover" />
      ) : (
        <span className="block w-full h-full animate-pulse" />
      )}
    </button>
  );
}

export function FilesModule() {
  const { session, can } = useAuth();
  const wsId = session?.activeWorkspace.id;

  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [search, setSearch] = useState('');
  const [filterScope, setFilterScope] = useState<'all' | 'shared' | 'internal'>('all');
  const [selectedFile, setSelectedFile] = useState<WorkspaceFile | null>(null);
  const [showUpload, setShowUpload] = useState(false);
  const [previewFile, setPreviewFile] = useState<WorkspaceFile | null>(null);
  const [pickedFile, setPickedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [rowError, setRowError] = useState('');
  const [uploadForm, setUploadForm] = useState({
    name: '',
    category: 'Deliverable',
    clientId: '',
    projectId: '',
    clientVisible: true,
  });

  const load = async () => {
    if (!wsId) return;
    const [fRes, cRes, pRes] = await Promise.all([
      apiRequest<{ files: WorkspaceFile[] }>('/api/files', {}, wsId),
      apiRequest<{ clients: Client[] }>('/api/clients', {}, wsId),
      apiRequest<{ projects: Project[] }>('/api/projects', {}, wsId),
    ]);
    setFiles(fRes.files);
    setClients(cRes.clients);
    setProjects(pRes.projects);
    setSelectedFile((prev) => {
      if (prev) return fRes.files.find((f) => f.id === prev.id) || fRes.files[0] || null;
      return fRes.files[0] || null;
    });
  };

  useEffect(() => {
    void load();
  }, [wsId]);

  const filtered = files.filter((f) => {
    const matchText =
      f.name.toLowerCase().includes(search.toLowerCase()) ||
      f.category.toLowerCase().includes(search.toLowerCase());
    const matchScope =
      filterScope === 'all' ||
      (filterScope === 'shared' && f.clientVisible) ||
      (filterScope === 'internal' && !f.clientVisible);
    return matchText && matchScope;
  });

  const resetUpload = () => {
    setPickedFile(null);
    setUploadPct(0);
    setUploadError('');
    setUploadForm({ name: '', category: 'Deliverable', clientId: '', projectId: '', clientVisible: true });
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsId) return;
    if (!pickedFile) {
      setUploadError('Choose a file from your device first.');
      return;
    }
    setUploading(true);
    setUploadError('');
    try {
      const saved = await uploadWorkspaceFile(pickedFile, uploadForm, wsId, setUploadPct);
      setShowUpload(false);
      resetUpload();
      setSelectedFile(saved);
      await load();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'The upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  const pickFile = (file: File | undefined) => {
    if (!file) return;
    setUploadError(file.size > MAX_UPLOAD_BYTES ? 'Files can be up to 25 MB.' : '');
    setPickedFile(file.size > MAX_UPLOAD_BYTES ? null : file);
    setUploadForm((prev) => ({ ...prev, name: file.name }));
    setShowUpload(true);
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    pickFile(e.target.files?.[0]);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (!can('files.write')) return;
    pickFile(e.dataTransfer.files?.[0]);
  };

  const handleDownload = async (f: WorkspaceFile) => {
    if (!wsId) return;
    setRowError('');
    try {
      await downloadWorkspaceFile(f.id, wsId);
    } catch (err) {
      setRowError(err instanceof Error ? err.message : 'Download failed.');
    }
  };

  const handleDelete = async (id: string) => {
    if (!wsId) return;
    await apiRequest(`/api/files/${id}`, { method: 'DELETE' }, wsId);
    await load();
  };

  const clientName = (id?: string) => clients.find((c) => c.id === id)?.businessName || 'Private Folder';

  const sharedCount = files.filter((f) => f.clientVisible).length;
  const internalCount = files.length - sharedCount;
  const totalBytes = files.reduce((s, f) => s + (f.sizeBytes || 0), 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-6 items-start">
        {/* Left File Vault */}
        <div className="bento-card p-5 sm:p-6 space-y-5 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#1F0A12] dark:text-[#F8EFF2]">
                File Manager
              </h1>
              <p className="text-xs sm:text-sm text-[#7E636C] dark:text-[#C2A4AE] mt-0.5 tabular-nums">
                {files.length} files · {formatBytes(totalBytes)} stored
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:flex-none sm:w-52">
                <Search className="w-3.5 h-3.5 text-[#8F747D] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search files..."
                  className="w-full pl-9 pr-3.5 py-2 text-xs sm:text-sm rounded-full input-surface"
                />
              </div>
              {can('files.write') && (
                <button
                  type="button"
                  onClick={() => setShowUpload(true)}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold btn-ink rounded-full inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add File</span>
                </button>
              )}
            </div>
          </div>

          {rowError && (
            <p role="alert" className="text-xs font-medium text-[#B42318]">
              {rowError}
            </p>
          )}
          <div className="space-y-3">
            {filtered.length === 0 ? (
              <div className="py-10 text-center text-sm text-[#7E636C] dark:text-[#C2A4AE]">
                No files match your filter.
              </div>
            ) : (
              filtered.map((f, idx) => {
                const theme = FILE_ROW_THEMES[idx % FILE_ROW_THEMES.length];
                const isSelected = selectedFile?.id === f.id;
                const sizeLabel = formatBytes(f.sizeBytes);

                return (
                  <div
                    key={f.id}
                    onClick={() => setSelectedFile(f)}
                    className={`group rounded-2xl p-3.5 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer transition-all ${theme.row} ${
                      isSelected ? `ring-2 ${theme.ring}` : ''
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                      <span className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${theme.iconBox}`}>
                        <Folder className="w-5 h-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className={`text-sm sm:text-[15px] font-semibold truncate ${theme.title}`}>
                          {f.name}
                        </p>
                        <p className="text-xs text-[#7E636C] dark:text-[#C2A4AE] truncate mt-0.5 sm:hidden">
                          {f.clientVisible ? clientName(f.clientId) : 'Private Folder'} · {sizeLabel}
                        </p>
                      </div>
                    </div>

                    <div className="hidden sm:flex items-center gap-6 shrink-0">
                      <span className="text-xs font-medium text-[#7E636C] dark:text-[#C2A4AE] w-32 truncate">
                        {f.clientVisible ? clientName(f.clientId) : 'Private Folder'}
                      </span>
                      <span className={`text-xs font-semibold tabular-nums w-16 text-right ${theme.size}`}>
                        {sizeLabel}
                      </span>
                    </div>

                    <div
                      className={`inline-flex items-center self-end sm:self-auto gap-1 px-2 py-1.5 rounded-xl shrink-0 ${theme.capsule}`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedFile(f);
                          setPreviewFile(f);
                        }}
                        className="p-1.5 rounded-lg hover:bg-white/60 dark:hover:bg-black/20 transition-colors"
                        title="Preview"
                        aria-label="Preview file"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDownload(f)}
                        className="p-1.5 rounded-lg hover:bg-white/60 dark:hover:bg-black/20 transition-colors"
                        title="Download"
                        aria-label="Download file"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      {session?.activeMembership.roleKey !== 'client' && can('files.write') && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(f.id)}
                          className="p-1.5 rounded-lg hover:bg-white/60 dark:hover:bg-black/20 transition-colors"
                          title="Delete"
                          aria-label="Delete file"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {can('files.write') && (
            <label
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleDrop}
              className="block cursor-pointer rounded-3xl border-2 border-dashed border-[#D8D8E0] dark:border-[#4B2031] hover:border-[#8F2246] bg-[#F7F7FA] dark:bg-[#1C0A11] p-8 sm:p-10 text-center transition-colors"
            >
              <input type="file" onChange={handleFileInputChange} className="hidden" />
              <span className="w-14 h-14 mx-auto rounded-2xl bg-[#F4F0FD] dark:bg-[#24183B] text-[#6842B5] dark:text-[#CBB5F7] flex items-center justify-center mb-3">
                <CloudUpload className="w-7 h-7" />
              </span>
              <p className="text-base font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                Drop Your Files Here
              </p>
              <p className="text-xs text-[#8F747D] dark:text-[#A68691] mt-1">
                PDF, DOCX, XLSX, or images · up to 25 MB
              </p>
            </label>
          )}
        </div>

        {/* Right Category Cards & Inspector */}
        <aside className="space-y-4 xl:sticky xl:top-24 min-w-0">
          <button
            type="button"
            onClick={() => setFilterScope('all')}
            className={`w-full rounded-3xl p-5 border-2 border-dashed text-center transition-all flex flex-col items-center gap-2.5 ${
              filterScope === 'all'
                ? 'border-[#6842B5] bg-[#F4F0FD] dark:bg-[#24183B]'
                : 'border-[#DEDEE6] dark:border-[#441D2D] bg-white dark:bg-[#230D16]'
            }`}
          >
            <span className="w-12 h-12 rounded-2xl bg-white/90 dark:bg-[#312152] text-[#6842B5] dark:text-[#CBB5F7] flex items-center justify-center">
              <Folder className="w-6 h-6" />
            </span>
            <div>
              <p className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">All Files</p>
              <p className="text-xs text-[#7E636C] dark:text-[#C2A4AE] mt-0.5 tabular-nums">
                {files.length} files · {formatBytes(totalBytes)}
              </p>
            </div>
          </button>

          <div className="grid grid-cols-2 xl:grid-cols-1 gap-3.5">
            <button
              type="button"
              onClick={() => setFilterScope(filterScope === 'shared' ? 'all' : 'shared')}
              className={`section-sage p-5 text-center transition-all flex flex-col items-center gap-2.5 ${
                filterScope === 'shared' ? 'ring-2 ring-[#1D7A4E]/50' : ''
              }`}
            >
              <span className="w-11 h-11 rounded-2xl bg-white/85 dark:bg-[#1B3A2A] text-[#1D7A4E] dark:text-[#7CE0AD] flex items-center justify-center">
                <Eye className="w-5 h-5" />
              </span>
              <div>
                <p className="text-sm font-semibold text-[#143D29] dark:text-[#F0FBF5]">Client Shared</p>
                <p className="text-xs text-[#3F6B54] dark:text-[#A5D9BE] tabular-nums">
                  {sharedCount} portal files
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setFilterScope(filterScope === 'internal' ? 'all' : 'internal')}
              className={`section-apricot p-5 text-center transition-all flex flex-col items-center gap-2.5 ${
                filterScope === 'internal' ? 'ring-2 ring-[#C26318]/50' : ''
              }`}
            >
              <span className="w-11 h-11 rounded-2xl bg-white/85 dark:bg-[#3A2414] text-[#B86117] dark:text-[#F5B97C] flex items-center justify-center">
                <FolderLock className="w-5 h-5" />
              </span>
              <div>
                <p className="text-sm font-semibold text-[#472509] dark:text-[#FFF4E8]">Internal Vault</p>
                <p className="text-xs text-[#7A4B22] dark:text-[#E2BA94] tabular-nums">
                  {internalCount} private docs
                </p>
              </div>
            </button>
          </div>

          {selectedFile && (
            <div className="bento-card p-5 space-y-4">
              <div className="flex items-start gap-3">
                <span className="w-10 h-10 rounded-2xl bg-[#FDF0F3] dark:bg-[#351422] text-[#9E244D] dark:text-[#F4B4C8] flex items-center justify-center shrink-0">
                  <HardDrive className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8F2246] dark:text-[#D6B08A]">
                    {selectedFile.category}
                  </p>
                  <h3 className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2] break-all mt-0.5">
                    {selectedFile.name}
                  </h3>
                  <p className="text-[11px] text-[#7E636C] dark:text-[#C2A4AE] mt-0.5">
                    {selectedFile.uploadedByName} · {selectedFile.createdAt.slice(0, 10)}
                  </p>
                </div>
              </div>

              <FileThumb file={selectedFile} onOpen={() => setPreviewFile(selectedFile)} />

              {selectedFile.storagePath ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewFile(selectedFile)}
                    className="py-2.5 text-xs font-semibold bento-soft rounded-full inline-flex items-center justify-center gap-2"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>View</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownload(selectedFile)}
                    className="py-2.5 text-xs font-semibold btn-ink rounded-full inline-flex items-center justify-center gap-2"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </button>
                </div>
              ) : (
                <p className="rounded-2xl bg-[#FEF4E8] dark:bg-[#2F1E10] px-3.5 py-3 text-xs text-[#7A3B0E] dark:text-[#F8C894] leading-relaxed">
                  This file was added before real uploads, so only its name was saved. Upload it again to view or
                  download it.
                </p>
              )}
            </div>
          )}
        </aside>
      </div>

      <SlideOverDrawer
        open={showUpload}
        onClose={() => {
          if (uploading) return;
          setShowUpload(false);
          resetUpload();
        }}
        title="Upload Document"
        subtitle="Attach deliverables or contracts"
        icon={Upload}
        tone="sky"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={uploading}
              onClick={() => {
                setShowUpload(false);
                resetUpload();
              }}
              className="px-4 py-2 text-sm font-medium bento-soft rounded-full disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="vault-upload-form"
              disabled={uploading || !pickedFile}
              className="px-5 py-2 text-sm font-semibold btn-ink rounded-full inline-flex items-center gap-2 disabled:opacity-60"
            >
              {uploading ? `Uploading ${uploadPct}%` : 'Upload'}
            </button>
          </div>
        }
      >
        <form id="vault-upload-form" onSubmit={handleUpload} className="space-y-4">
          <label className="block cursor-pointer rounded-2xl border-2 border-dashed border-[#D8D8E0] dark:border-[#4B2031] hover:border-[#8F2246] bg-[#F7F7FA] dark:bg-[#1C0A11] p-5 text-center transition-colors">
            <input type="file" onChange={handleFileInputChange} className="hidden" />
            <div className="w-10 h-10 mx-auto rounded-xl bg-[#F4F0FD] text-[#6842B5] dark:bg-[#24183B] dark:text-[#CBB5F7] flex items-center justify-center mb-2">
              <Upload className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2] break-all">
              {pickedFile ? pickedFile.name : 'Click to choose a file'}
            </p>
            <p className="text-xs text-[#7E636C] dark:text-[#C2A4AE] mt-0.5">
              {pickedFile ? `${formatBytes(pickedFile.size)} · click to change` : 'Any document or image · up to 25 MB'}
            </p>
          </label>
          {uploading && (
            <div className="h-2 rounded-full bg-[#ECECF1] dark:bg-[#391826] overflow-hidden" aria-hidden>
              <div className="h-full bg-[#8F2246] transition-all" style={{ width: `${uploadPct}%` }} />
            </div>
          )}
          {uploadError && (
            <p role="alert" className="text-xs font-medium text-[#B42318]">
              {uploadError}
            </p>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
              File Name
            </label>
            <input
              required
              value={uploadForm.name}
              onChange={(e) => setUploadForm({ ...uploadForm, name: e.target.value })}
              placeholder="Q4_Implementation_Roadmap.pdf"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
              Category
            </label>
            <OptionPills
              value={uploadForm.category}
              onChange={(category) => setUploadForm({ ...uploadForm, category })}
              items={[
                { value: 'Deliverable', label: 'Deliverable', tone: 'sky' },
                { value: 'Contract', label: 'Contract', tone: 'sand' },
                { value: 'SOP', label: 'SOP', tone: 'lavender' },
                { value: 'Brief', label: 'Brief', tone: 'sage' },
                { value: 'Invoice', label: 'Invoice', tone: 'rose' },
              ]}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
                Client
              </label>
              <select
                value={uploadForm.clientId}
                onChange={(e) => setUploadForm({ ...uploadForm, clientId: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
              >
                <option value="">Workspace General</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.businessName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
                Project
              </label>
              <select
                value={uploadForm.projectId}
                onChange={(e) => setUploadForm({ ...uploadForm, projectId: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
              >
                <option value="">None</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {session?.activeMembership.roleKey !== 'client' && (
            <ToggleSwitch
              checked={uploadForm.clientVisible}
              onChange={(clientVisible) => setUploadForm({ ...uploadForm, clientVisible })}
              label="Share in Client Portal"
              hint="Allow client stakeholders to preview & download"
            />
          )}
        </form>
      </SlideOverDrawer>

      <FilePreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />
    </div>
  );
}
