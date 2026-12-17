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
    label: 'Perform Task',
    hint: 'Draft deliverable',
    icon: Wand2,
    badgeClass: 'bg-[#EAE2FB] text-[#6D28D9] dark:bg-[#2C1D4A] dark:text-[#D7C4FA]',
  },
  {
    id: 'subtasks',
    label: 'Execution Plan',
    hint: 'Step checklist',
    icon: ListChecks,
    badgeClass: 'bg-[#DCF3E6] text-[#15803D] dark:bg-[#173626] dark:text-[#92E3B5]',
  },
  {
    id: 'client_update',
    label: 'Client Update',
    hint: 'Status email',
    icon: Mail,
    badgeClass: 'bg-[#FDEBD6] text-[#B45309] dark:bg-[#3A2413] dark:text-[#F6C896]',
  },
  {
    id: 'sop_draft',
    label: 'Turn into SOP',
    hint: 'Team playbook',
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

  return (
    <div
      className="fixed inset-0 z-[75] flex items-end sm:items-stretch sm:justify-end bg-[#1F050E]/55 backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-label="AI Task Assistant"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="drawer-panel w-full sm:max-w-2xl drawer-surface border shadow-2xl flex flex-col max-h-[94vh] sm:max-h-none sm:h-[calc(100vh-1.5rem)] sm:my-3 sm:mr-3 rounded-t-3xl sm:rounded-3xl overflow-hidden text-[#2E0B18] dark:text-[#F8EFF2]">
        {/* Mobile grabber */}
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center drawer-header-surface">
          <span className="w-10 h-1 rounded-full bg-[#C9A8B2] dark:bg-[#6E3046]" />
        </div>

        {/* Header */}
        <div className="px-5 py-4 border-b drawer-header-surface flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-[#EAE2FB] dark:bg-[#2C1D4A] text-[#6D28D9] dark:text-[#D7C4FA] border border-[#D5C6F5] dark:border-[#4B337A] flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-semibold truncate">
                  AI Task Performer
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-[#FAF1E4] text-[#8C5E30] dark:bg-[#342316] dark:text-[#E6C5A3] shrink-0">
                  Live AI
                </span>
              </div>
              <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] truncate">
                Execute deliverables, action steps, client updates, or SOP playbooks
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-[#70555E] dark:text-[#C2A4AE] hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
            aria-label="Close AI Task Assistant"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {/* Task Selector or Custom Task Input */}
          <div className="rounded-2xl p-4 bg-[#F6EFE7] dark:bg-[#2A111B] border border-[#E3D6C9] dark:border-[#421C2B] space-y-3">
            {availableTasks.length > 0 && (
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#70555E] dark:text-[#C2A4AE] mb-1.5">
                  Target Workspace Task
                </label>
                <select
                  value={selectedTaskId}
                  onChange={(e) => handleSelectExistingTask(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm font-medium rounded-xl input-surface"
                >
                  <option value="">+ Custom ad-hoc task...</option>
                  {availableTasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      [{t.priority.toUpperCase()}] {t.title} (Due {t.dueDate})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {!activeTask ? (
              <div className="space-y-2.5">
                <input
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="What task should AI help you perform?"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
                />
                <textarea
                  rows={2}
                  value={customDescription}
                  onChange={(e) => setCustomDescription(e.target.value)}
                  placeholder="Optional context, client name, or deliverable details..."
                  className="w-full px-3.5 py-2 text-xs sm:text-sm rounded-xl input-surface"
                />
              </div>
            ) : (
              <div className="flex items-start justify-between gap-3 pt-1">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                    {activeTask.title}
                  </p>
                  <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] mt-0.5 line-clamp-2">
                    {activeTask.description || 'Ready for AI execution and structured output.'}
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold capitalize bg-[#FAF0F3] text-[#8F2246] dark:bg-[#3A1624] dark:text-[#F2B5C7] shrink-0">
                  {activeTask.priority}
                </span>
              </div>
            )}
          </div>

          {/* 3D Action Mode Grid */}
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#70555E] dark:text-[#C2A4AE]">
              Choose how AI should help
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              {ACTION_MODES.map((m) => {
                const Icon = m.icon;
                const active = actionMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setActionMode(m.id)}
                    className={`p-3 rounded-2xl border text-left transition-all flex items-center gap-3 ${
                      active
                        ? 'bg-[#FFFDFB] dark:bg-[#321420] border-[#8F2246] dark:border-[#D6B08A] ring-2 ring-[#8F2246]/15 shadow-sm'
                        : 'bg-[#FAF5EF] dark:bg-[#230D16] border-[#E3D6C9] dark:border-[#3E1A28] hover:border-[#C69C72]'
                    }`}
                  >
                    <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${m.badgeClass}`}>
                      <Icon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold truncate">{m.label}</p>
                      <p className="text-[11px] text-[#70555E] dark:text-[#C2A4AE] truncate">
                        {m.hint}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Direction & Execute Bar */}
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              value={customInstruction}
              onChange={(e) => setCustomInstruction(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !running) {
                  e.preventDefault();
                  void handleRunAi();
                }
              }}
              placeholder="Optional: Add specific tone, numbers, or instructions..."
              className="flex-1 min-w-0 px-4 py-2.5 text-sm rounded-full input-surface"
            />
            <button
              type="button"
              disabled={running}
              onClick={() => void handleRunAi()}
              className="px-5 py-2.5 text-sm font-semibold btn-ink rounded-full inline-flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-60 shrink-0"
            >
              {running ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Performing...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-[#D6B08A] dark:text-[#6F1634]" />
                  <span>Run AI Now</span>
                </>
              )}
            </button>
          </div>

          {/* Error Display */}
          {error && (
            <div className="p-4 rounded-2xl bg-[#FAF0F3] dark:bg-[#3A1624] border border-[#E5B8C6] dark:border-[#6F2640] flex items-start gap-3 text-xs sm:text-sm text-[#6F1634] dark:text-[#F6C8D6]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <p>{error}</p>
            </div>
          )}

          {/* Saved Confirmation */}
          {savedBanner && (
            <div className="p-3.5 rounded-2xl bg-[#FAF2E6] dark:bg-[#322116] border border-[#E5CFAF] dark:border-[#5C3D24] flex items-center gap-2.5 text-xs sm:text-sm font-medium text-[#6E4822] dark:text-[#EED0AE]">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{savedBanner}</span>
            </div>
          )}

          {/* AI Result Output */}
          {result && (
            <div className="space-y-4">
              <div className="rounded-3xl p-5 bg-gradient-to-br from-[#FAF2E6] via-[#FFFDFB] to-[#FAF0F3] dark:from-[#2C101B] dark:via-[#230D16] dark:to-[#2C1A13] border border-[#E3D3C4] dark:border-[#4B2031] space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8F2246] dark:text-[#D6B08A]">
                      {result.headline}
                    </p>
                    <h3 className="text-base sm:text-lg font-semibold mt-0.5">
                      {result.deliverableTitle}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="px-3 py-1.5 rounded-full bg-[#FFFDFB] dark:bg-[#321420] border border-[#E3D6C9] dark:border-[#4B2031] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 hover:border-[#8F2246]"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>

                <p className="text-xs sm:text-sm text-[#6D4D57] dark:text-[#CAAEB8]">
                  {result.summary}
                </p>

                <div className="rounded-2xl bg-[#FFFDFB] dark:bg-[#190810] border border-[#E8DDD1] dark:border-[#3D1827] p-4 max-h-72 overflow-y-auto">
                  <pre className="whitespace-pre-wrap font-sans text-xs sm:text-sm leading-relaxed text-[#2E0B18] dark:text-[#F4E6EB]">
                    {result.deliverableContent}
                  </pre>
                </div>
              </div>

              {/* Action Steps Checklist */}
              {result.actionSteps.length > 0 && (
                <div className="bento-card p-4 sm:p-5 space-y-3">
                  <div className="flex items-center gap-2.5">
                    <span className="w-8 h-8 rounded-lg bg-[#DCF3E6] text-[#15803D] dark:bg-[#173626] dark:text-[#92E3B5] flex items-center justify-center shrink-0">
                      <FileText className="w-4 h-4" />
                    </span>
                    <h4 className="text-xs sm:text-sm font-semibold">
                      Execution Checklist
                    </h4>
                  </div>
                  <div className="space-y-2">
                    {result.actionSteps.map((step, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-2xl bg-[#F6EFE7] dark:bg-[#2B111C] flex items-start justify-between gap-3 text-xs"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="w-5 h-5 rounded-full bg-[#8F2246] text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                              {step.step}
                            </p>
                            <p className="text-[11px] text-[#70555E] dark:text-[#C2A4AE] mt-0.5">
                              Owner: {step.ownerHint}
                            </p>
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-[#FFFDFB] dark:bg-[#3A1624] text-[10px] font-semibold text-[#8C5E30] dark:text-[#E6C5A3] shrink-0 whitespace-nowrap">
                          {step.eta}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sticky Action Footer when result exists */}
        {result && (
          <div className="px-5 py-3.5 border-t border-[#E3D6C9] dark:border-[#3E1A28] bg-[#F7EFE6]/95 dark:bg-[#230C15]/95 pb-safe flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              {activeTask && (
                <button
                  type="button"
                  disabled={savingAction !== null}
                  onClick={() => void handleApplyToTask()}
                  className="px-4 py-2 text-xs font-semibold btn-ink rounded-full inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {savingAction === 'task'
                      ? 'Saving...'
                      : `Save & Mark ${result.recommendedNextStatus.replace('_', ' ')}`}
                  </span>
                </button>
              )}
              {activeTask && can('tasks.write') && result.recommendedNextStatus !== 'completed' && (
                <button
                  type="button"
                  disabled={savingAction !== null}
                  onClick={() => void handleApplyToTask('completed')}
                  className="px-3.5 py-2 text-xs font-semibold bg-[#FAF1E4] hover:bg-[#F1DFC7] dark:bg-[#342316] text-[#6E4822] dark:text-[#E6C5A3] border border-[#E5CFAF] dark:border-[#5A3A22] rounded-full inline-flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Save &amp; Complete</span>
                </button>
              )}
              {can('sops.write') && (
                <button
                  type="button"
                  disabled={savingAction !== null}
                  onClick={() => void handleSaveAsSop()}
                  className="px-3.5 py-2 text-xs font-semibold bg-[#FFFDFB] hover:bg-[#F6EFE7] dark:bg-[#2D121D] border border-[#E3D6C9] dark:border-[#4B2031] rounded-full inline-flex items-center gap-1.5"
                >
                  <BookOpen className="w-3.5 h-3.5 text-[#8F2246] dark:text-[#D6B08A]" />
                  <span>{savingAction === 'sop' ? 'Saving SOP...' : 'Save as SOP'}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
