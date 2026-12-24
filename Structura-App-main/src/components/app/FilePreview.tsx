import React, { useEffect, useState } from 'react';
import { Download, ExternalLink, FileWarning, Loader2, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ApiError } from '../../lib/api';
import { downloadWorkspaceFile, formatBytes, getFileLink, previewKind } from '../../lib/fileUpload';

interface PreviewTarget {
  id: string;
  name: string;
  mimeType?: string;
}

/**
 * Full-screen viewer for a stored workspace file. The file is fetched through a
 * short-lived signed link and shown from a local blob, so nothing is cached publicly.
 */
export function FilePreviewModal({ file, onClose }: { file: PreviewTarget | null; onClose: () => void }) {
  const { session } = useAuth();
  const wsId = session?.activeWorkspace.id;
  const [state, setState] = useState<
    | { status: 'loading' }
    | { status: 'ready'; blobUrl: string; kind: ReturnType<typeof previewKind>; text?: string; size: number; mime: string }
    | { status: 'missing'; message: string }
    | { status: 'error'; message: string }
  >({ status: 'loading' });
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!file || !wsId) return;
    let cancelled = false;
    let blobUrl = '';
    setState({ status: 'loading' });
    (async () => {
      try {
        const link = await getFileLink(file.id, wsId);
        const kind = previewKind(link.mimeType, link.name);
        if (kind === 'none') {
          if (!cancelled) setState({ status: 'ready', blobUrl: '', kind, size: link.sizeBytes, mime: link.mimeType });
          return;
        }
        if (kind === 'pdf') {
          // Browsers render PDFs best straight from the short-lived signed link.
          if (!cancelled) setState({ status: 'ready', blobUrl: link.url, kind, size: link.sizeBytes, mime: link.mimeType });
          return;
        }
        const resp = await fetch(link.url, { credentials: link.url.startsWith('/') ? 'include' : 'omit' });
        if (!resp.ok) throw new Error('Could not load the file.');
        const raw = await resp.blob();
        // Re-type the blob so the browser renders it with the right viewer.
        const blob = new Blob([raw], { type: link.mimeType || raw.type });
        const text = kind === 'text' ? (await blob.text()).slice(0, 200000) : undefined;
        blobUrl = URL.createObjectURL(blob);
        if (!cancelled) setState({ status: 'ready', blobUrl, kind, text, size: blob.size, mime: link.mimeType });
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.code === 'FILE_NOT_STORED') {
          setState({ status: 'missing', message: err.message });
        } else {
          setState({ status: 'error', message: err instanceof Error ? err.message : 'Could not open the file.' });
        }
      }
    })();
    return () => {
      cancelled = true;
      if (blobUrl.startsWith('blob:')) URL.revokeObjectURL(blobUrl);
    };
  }, [file?.id, wsId]);

  useEffect(() => {
    if (!file) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [file, onClose]);

  if (!file) return null;

  const handleDownload = async () => {
    if (!wsId) return;
    setDownloading(true);
    try {
      await downloadWorkspaceFile(file.id, wsId);
    } catch (err) {
      setState({ status: 'error', message: err instanceof Error ? err.message : 'Download failed.' });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/70 backdrop-blur-sm flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${file.name}`}
      onClick={onClose}
    >
      <div
        className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3 bg-white dark:bg-[#1C0A11] border-b border-[#E8E8EE] dark:border-[#3E1A28]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2] truncate">{file.name}</p>
          {state.status === 'ready' && (
            <p className="text-[11px] text-[#7E636C] dark:text-[#C2A4AE]">{formatBytes(state.size)}</p>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {state.status === 'ready' && state.kind === 'pdf' && (
            <a
              href={state.blobUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex px-3.5 py-2 text-xs font-semibold bento-soft rounded-full items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open in new tab
            </a>
          )}
          {state.status !== 'missing' && (
            <button
              type="button"
              onClick={() => void handleDownload()}
              disabled={downloading}
              className="px-3.5 py-2 text-xs font-semibold btn-ink rounded-full inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {downloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              Download
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="p-2 rounded-full bento-soft"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 flex items-center justify-center p-3 sm:p-6" onClick={(e) => e.stopPropagation()}>
        {state.status === 'loading' && <Loader2 className="w-8 h-8 text-white animate-spin" aria-label="Loading" />}

        {(state.status === 'missing' || state.status === 'error') && (
          <div className="bento-card max-w-sm p-6 text-center space-y-2">
            <FileWarning className="w-8 h-8 mx-auto text-[#B86117]" />
            <p className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
              {state.status === 'missing' ? 'Nothing to preview' : "Couldn't open this file"}
            </p>
            <p className="text-xs text-[#70555E] dark:text-[#C2A4AE]">{state.message}</p>
          </div>
        )}

        {state.status === 'ready' && state.kind === 'image' && (
          <img src={state.blobUrl} alt={file.name} className="max-w-full max-h-full object-contain rounded-lg shadow-2xl bg-white" />
        )}
        {state.status === 'ready' && state.kind === 'pdf' && (
          <iframe title={file.name} src={state.blobUrl} className="w-full h-full max-w-5xl rounded-lg bg-white" />
        )}
        {state.status === 'ready' && state.kind === 'video' && (
          <video src={state.blobUrl} controls className="max-w-full max-h-full rounded-lg bg-black" />
        )}
        {state.status === 'ready' && state.kind === 'audio' && <audio src={state.blobUrl} controls className="w-full max-w-md" />}
        {state.status === 'ready' && state.kind === 'text' && (
          <pre className="w-full h-full max-w-4xl overflow-auto rounded-lg bg-white dark:bg-[#1C0A11] p-4 text-xs text-[#2E0B18] dark:text-[#F8EFF2] whitespace-pre-wrap">
            {state.text}
          </pre>
        )}
        {state.status === 'ready' && state.kind === 'none' && (
          <div className="bento-card max-w-sm p-6 text-center space-y-2">
            <p className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">No preview for this file type</p>
            <p className="text-xs text-[#70555E] dark:text-[#C2A4AE]">Download it to open it on your device.</p>
          </div>
        )}
      </div>
    </div>
  );
}
