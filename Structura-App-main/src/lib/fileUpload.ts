import { apiRequest } from './api';
import type { WorkspaceFile } from '../types/database';

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export interface UploadMeta {
  name?: string;
  category?: string;
  clientId?: string;
  projectId?: string;
  clientVisible?: boolean;
  conversationId?: string;
}

function putBytes(url: string, file: File, local: boolean, onProgress?: (pct: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    if (local) {
      xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
      xhr.withCredentials = true;
    } else {
      xhr.setRequestHeader('x-upsert', 'false');
      xhr.setRequestHeader('cache-control', 'max-age=3600');
    }
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new Error(xhr.status === 413 ? 'Files can be up to 25 MB.' : 'The upload failed. Please try again.'));
    xhr.onerror = () => reject(new Error('The upload failed. Check your connection and try again.'));
    xhr.send(file);
  });
}

/** Uploads the real file: reserve → send bytes → confirm. */
export async function uploadWorkspaceFile(
  file: File,
  meta: UploadMeta,
  workspaceId: string,
  onProgress?: (pct: number) => void
): Promise<WorkspaceFile> {
  if (file.size > MAX_UPLOAD_BYTES) throw new Error('Files can be up to 25 MB.');
  if (file.size === 0) throw new Error('That file looks empty.');
  const { file: record, upload } = await apiRequest<{
    file: WorkspaceFile;
    upload: { url: string; local: boolean };
  }>(
    '/api/files/upload',
    {
      method: 'POST',
      body: JSON.stringify({
        ...meta,
        name: meta.name?.trim() || file.name,
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
      }),
    },
    workspaceId
  );
  await putBytes(upload.url, file, upload.local, onProgress);
  const done = await apiRequest<{ file: WorkspaceFile }>(
    `/api/files/${record.id}/complete`,
    { method: 'POST' },
    workspaceId
  );
  return done.file;
}

export async function getFileLink(fileId: string, workspaceId: string, download = false) {
  return apiRequest<{ url: string; name: string; mimeType: string; sizeBytes: number }>(
    `/api/files/${fileId}/open${download ? '?download=1' : ''}`,
    {},
    workspaceId
  );
}

/** Starts a real download of the stored file. */
export async function downloadWorkspaceFile(fileId: string, workspaceId: string): Promise<void> {
  const link = await getFileLink(fileId, workspaceId, true);
  const a = document.createElement('a');
  a.href = link.url;
  a.download = link.name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export type PreviewKind = 'image' | 'pdf' | 'video' | 'audio' | 'text' | 'none';

export function previewKind(mimeType: string, name: string): PreviewKind {
  const m = (mimeType || '').toLowerCase();
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (m === 'image/svg+xml' || ext === 'svg') return 'none';
  if (m.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp'].includes(ext)) return 'image';
  if (m === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (m.startsWith('video/') || ['mp4', 'webm', 'mov'].includes(ext)) return 'video';
  if (m.startsWith('audio/') || ['mp3', 'wav', 'm4a', 'ogg'].includes(ext)) return 'audio';
  if (m.startsWith('text/') || ['txt', 'csv', 'md', 'json', 'log'].includes(ext)) return 'text';
  return 'none';
}

export function formatBytes(bytes: number): string {
  if (!bytes) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
