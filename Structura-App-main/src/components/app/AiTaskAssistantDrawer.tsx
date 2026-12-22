import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardCopy,
  FileText,
  ListChecks,
  Loader2,
  Mail,
  Send,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import type { TaskItem } from '../../types/database';

export type AiTaskActionMode = 'execute' | 'subtasks' | 'client_update' | 'sop_draft' | 'custom';

export interface AiPerformResult {
  headline: string;
  summary: string;
  deliverableTitle: string;
  deliverableContent: string;
  actionSteps: {
    step: string;
    ownerHint: string;
    eta: string;
  }[];
  recommendedNextStatus: 'in_progress' | 'review' | 'completed';
}

const ACTION_MODES: {
  id: AiTaskActionMode;
  label: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeClass: string;
}[] = [
  {
    id: 'execute',
    label: 'Do the task',
    hint: 'Write the finished work',
    icon: Wand2,
    badgeClass: 'bg-[#EAE2FB] text-[#6D28D9] dark:bg-[#2C1D4A] dark:text-[#D7C4FA]',
  },
  {
    id: 'subtasks',
    label: 'Plan the steps',
    hint: 'A simple checklist',
    icon: ListChecks,
    badgeClass: 'bg-[#DCF3E6] text-[#15803D] dark:bg-[#173626] dark:text-[#92E3B5]',
  },
  {
    id: 'client_update',
    label: 'Client update',
    hint: 'A ready-to-send email',
    icon: Mail,
    badgeClass: 'bg-[#FDEBD6] text-[#B45309] dark:bg-[#3A2413] dark:text-[#F6C896]',
  },
  {
    id: 'sop_draft',
    label: 'Make an SOP',
    hint: 'Reusable how-to guide',
    icon: BookOpen,
    badgeClass: 'bg-[#FDE6EC] text-[#A5264F] dark:bg-[#3C1524] dark:text-[#F6B4C8]',
  },
];

export function AiTaskAssistantDrawer({
  open,
  onClose,
  task,
  availableTasks = [],
  onTaskUpdated,
}: {
  open: boolean;
  onClose: () => void;
  task: TaskItem | null;
  availableTasks?: TaskItem[];
  onTaskUpdated?: () => void | Promise<void>;
}) {
  const { session, can } = useAuth();
  const wsId = session?.activeWorkspace.id;

  const [selectedTaskId, setSelectedTaskId] = useState<string>(task?.id || '');
  const [customTitle, setCustomTitle] = useState('');
  const [customDescription, setCustomDescription] = useState('');
  const [actionMode, setActionMode] = useState<AiTaskActionMode>('execute');
  const [customInstruction, setCustomInstruction] = useState('');

  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AiPerformResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [savingAction, setSavingAction] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (task) {
      setSelectedTaskId(task.id);
      setCustomTitle(task.title);
      setCustomDescription(task.description || '');
    } else if (availableTasks.length > 0) {
      const firstOpen = availableTasks.find((t) => t.status !== 'completed') || availableTasks[0];
      setSelectedTaskId(firstOpen.id);
      setCustomTitle(firstOpen.title);
      setCustomDescription(firstOpen.description || '');
    } else {
      setSelectedTaskId('');
      setCustomTitle('');
      setCustomDescription('');
    }
    setResult(null);
    setError(null);
    setSavedBanner(null);
    setActionMode('execute');
    setCustomInstruction('');
  }, [open, task, availableTasks]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const activeTask =
    (task && task.id === selectedTaskId ? task : null) ||
    availableTasks.find((t) => t.id === selectedTaskId) ||
    null;

  const handleSelectExistingTask = (id: string) => {
    setSelectedTaskId(id);
    const found = availableTasks.find((t) => t.id === id) || (task?.id === id ? task : null);
    if (found) {
      setCustomTitle(found.title);
      setCustomDescription(found.description || '');
    } else {
      setCustomTitle('');
      setCustomDescription('');
    }
    setResult(null);
    setError(null);
    setSavedBanner(null);
  };

  const handleRunAi = async (overrideMode?: AiTaskActionMode) => {
    if (!wsId) return;
    const titleToRun = (activeTask?.title || customTitle).trim();
    if (!titleToRun) {
      setError('Select a task or enter a task title for AI to perform.');
      return;
    }

    const modeToUse = overrideMode || (customInstruction.trim() && actionMode === 'custom' ? 'custom' : actionMode);
    setRunning(true);
    setError(null);
    setSavedBanner(null);

    try {
      const data = await apiRequest<{ result: AiPerformResult }>(
        '/api/ai/perform-task',
        {
          method: 'POST',
          body: JSON.stringify({
            taskId: activeTask?.id,
            title: titleToRun,
            description: activeTask?.description || customDescription,
            priority: activeTask?.priority || 'high',
            dueDate: activeTask?.dueDate || new Date().toISOString().slice(0, 10),
            actionType: modeToUse,
            customInstruction: customInstruction.trim() || undefined,
          }),
        },
        wsId
      );
      setResult(data.result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to perform task with AI right now.');
    } finally {
      setRunning(false);
    }
  };

  const handleCopy = async () => {
    if (!result) return;
    const fullText = `${result.deliverableTitle}\n\n${result.deliverableContent}\n\nNext Steps:\n${result.actionSteps
      .map((s, i) => `${i + 1}. ${s.step} (${s.ownerHint} · ${s.eta})`)
      .join('\n')}`;
    await navigator.clipboard.writeText(fullText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  };

  const handleApplyToTask = async (nextStatus?: 'in_progress' | 'review' | 'completed') => {
    if (!wsId || !result || !activeTask) return;
    setSavingAction('task');
    try {
      const noteText = `[AI Output — ${result.deliverableTitle}]\n${result.summary}\n\n${result.deliverableContent}`;
      await apiRequest(
        `/api/tasks/${activeTask.id}/comments`,
        { method: 'POST', body: JSON.stringify({ body: noteText }) },
        wsId
      );
      if (can('tasks.write')) {
        await apiRequest(
          `/api/tasks/${activeTask.id}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              status: nextStatus || result.recommendedNextStatus,
              description: activeTask.description
                ? `${activeTask.description}\n\nAI Summary: ${result.summary}`
                : result.summary,
            }),
          },
          wsId
        );
      }
      setSavedBanner(
        `Saved AI deliverable to "${activeTask.title}" and updated status to ${(
          nextStatus || result.recommendedNextStatus
        ).replace('_', ' ')}.`
      );
      await onTaskUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save output to task.');
    } finally {
      setSavingAction(null);
    }
  };

  const handleSaveAsSop = async () => {
    if (!wsId || !result) return;
    setSavingAction('sop');
    try {
      await apiRequest(
        '/api/sops',
        {
          method: 'POST',
          body: JSON.stringify({
            title: result.deliverableTitle,
            category: 'Operations',
            status: 'draft',
            visibility: 'internal',
            content: `# ${result.deliverableTitle}\n\n${result.deliverableContent}\n\n## Action Checklist\n${result.actionSteps
              .map((s, idx) => `${idx + 1}. **${s.step}** — _${s.ownerHint} (${s.eta})_`)
              .join('\n')}`,
          }),
        },
        wsId
      );
      setSavedBanner(`Saved "${result.deliverableTitle}" as a new SOP draft.`);
      await onTaskUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save SOP draft.');
    } finally {
      setSavingAction(null);
    }
  };

  const activeMode = ACTION_MODES.find((m) => m.id === actionMode) || ACTION_MODES[0];
  const muted = 'text-[#6B6470] dark:text-[#C2A4AE]';

  return (
    <div
      className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-[#140309]/45 backdrop-blur-[2px] p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="AI assistant"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-[560px] bg-white dark:bg-[#1E0A12] border border-[#ECECF1] dark:border-[#3E1A28] shadow-[0_30px_80px_-30px_rgba(20,3,9,0.45)] flex flex-col max-h-[92vh] rounded-t-[28px] sm:rounded-[28px] overflow-hidden text-[#1F0A12] dark:text-[#F8EFF2]">
        {/* Header */}
        <div className="px-6 pt-5 pb-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-full bg-[#1F0A12] dark:bg-white text-white dark:text-[#1F0A12] flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-base font-semibold leading-tight">Ask AI</h2>
              <p className={`text-xs ${muted}`}>Get a task done in one click</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[#F5F5F8] dark:hover:bg-white/10"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 pb-6 space-y-5">
          {!result ? (
            <>
              <div>
                <label className="block text-xs font-semibold mb-2">Which task?</label>
                {availableTasks.length > 0 && (
                  <select
                    value={selectedTaskId}
                    onChange={(e) => handleSelectExistingTask(e.target.value)}
                    className="w-full px-4 py-3 text-sm rounded-2xl input-surface"
                  >
                    {availableTasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                    <option value="">Something else…</option>
                  </select>
                )}
                {!activeTask && (
                  <input
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="Describe what you need done"
                    className="mt-2 w-full px-4 py-3 text-sm rounded-2xl input-surface"
                    autoFocus
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold mb-2">What should AI do?</label>
                <div className="grid grid-cols-2 gap-2">
                  {ACTION_MODES.map((m) => {
                    const Icon = m.icon;
                    const active = actionMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setActionMode(m.id)}
                        aria-pressed={active}
                        className={`px-3.5 py-3 rounded-2xl text-left transition-colors flex items-center gap-2.5 border ${
                          active
                            ? 'bg-[#1F0A12] text-white border-[#1F0A12] dark:bg-white dark:text-[#1F0A12] dark:border-white'
                            : 'bg-[#F7F7FA] border-transparent hover:border-[#E4E4EA] dark:bg-white/5 dark:hover:border-white/10'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold leading-tight">{m.label}</span>
                          <span className={`block text-[11px] leading-tight mt-0.5 ${active ? 'opacity-70' : muted}`}>
                            {m.hint}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <input
                value={customInstruction}
                onChange={(e) => setCustomInstruction(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !running) {
                    e.preventDefault();
                    void handleRunAi();
                  }
                }}
                placeholder="Anything to add? (optional)"
                className="w-full px-4 py-3 text-sm rounded-2xl input-surface"
              />

              {error && (
                <p className="flex items-start gap-2 text-sm text-[#9F1F44] dark:text-[#F6C8D6]">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  {error}
                </p>
              )}

              <button
                type="button"
                disabled={running}
                onClick={() => void handleRunAi()}
                className="w-full py-3.5 rounded-full text-sm font-semibold btn-burgundy inline-flex items-center justify-center gap-2 disabled:opacity-70"
              >
                {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                {running ? 'Working on it…' : 'Generate'}
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#F7F7FA] dark:bg-white/5 px-4 py-2.5">
                <p className={`text-xs truncate ${muted}`}>
                  <span className="font-semibold text-[#1F0A12] dark:text-white">{activeMode.label}</span>
                  {' · '}
                  {activeTask?.title || customTitle}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setResult(null);
                    setSavedBanner(null);
                    setError(null);
                  }}
                  className="text-xs font-semibold text-[#A5264F] dark:text-[#D6B08A] shrink-0"
                >
                  Start over
                </button>
              </div>

              <div>
                <div className="flex items-start justify-between gap-3">
                  <h3 className="text-lg font-semibold leading-snug">{result.deliverableTitle}</h3>
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="px-3 py-1.5 rounded-full border border-[#ECECF1] dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 hover:bg-[#F7F7FA] dark:hover:bg-white/5"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
                {result.summary && <p className={`mt-1.5 text-sm ${muted}`}>{result.summary}</p>}
                <div className="mt-4 rounded-2xl border border-[#ECECF1] dark:border-white/10 p-4 max-h-[40vh] overflow-y-auto">
                  <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">{result.deliverableContent}</pre>
                </div>
              </div>

              {result.actionSteps.length > 0 && (
                <div>
                  <p className="text-xs font-semibold mb-2">Next steps</p>
                  <ol className="space-y-2">
                    {result.actionSteps.map((step, idx) => (
                      <li key={idx} className="flex items-start gap-3 text-sm">
                        <span className="w-5 h-5 rounded-full bg-[#F1EFF3] dark:bg-white/10 text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                          {idx + 1}
                        </span>
                        <span className="min-w-0">
                          {step.step}
                          <span className={`block text-xs ${muted}`}>
                            {step.ownerHint}
                            {step.eta ? ` · ${step.eta}` : ''}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {error && (
                <p className="flex items-start gap-2 text-sm text-[#9F1F44] dark:text-[#F6C8D6]">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  {error}
                </p>
              )}
              {savedBanner && (
                <p className="flex items-center gap-2 text-sm font-medium text-[#1D7A4E] dark:text-[#7CE0AD]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  {savedBanner}
                </p>
              )}
            </>
          )}
        </div>

        {result && (
          <div className="px-6 py-4 border-t border-[#F1F1F5] dark:border-white/10 pb-safe flex flex-wrap items-center gap-2 shrink-0">
            {activeTask && (
              <button
                type="button"
                disabled={savingAction !== null}
                onClick={() => void handleApplyToTask()}
                className="px-5 py-2.5 text-sm font-semibold btn-burgundy rounded-full inline-flex items-center gap-2 disabled:opacity-60"
              >
                <Send className="w-4 h-4" />
                {savingAction === 'task' ? 'Saving…' : 'Save to task'}
              </button>
            )}
            {activeTask && can('tasks.write') && result.recommendedNextStatus !== 'completed' && (
              <button
                type="button"
                disabled={savingAction !== null}
                onClick={() => void handleApplyToTask('completed')}
                className="px-4 py-2.5 text-sm font-semibold rounded-full border border-[#ECECF1] dark:border-white/10 hover:bg-[#F7F7FA] dark:hover:bg-white/5 inline-flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" /> Save &amp; mark done
              </button>
            )}
            {can('sops.write') && (
              <button
                type="button"
                disabled={savingAction !== null}
                onClick={() => void handleSaveAsSop()}
                className={`px-3 py-2.5 text-sm font-semibold rounded-full hover:bg-[#F7F7FA] dark:hover:bg-white/5 inline-flex items-center gap-1.5 ${muted}`}
              >
                <BookOpen className="w-4 h-4" /> {savingAction === 'sop' ? 'Saving…' : 'Save as SOP'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
