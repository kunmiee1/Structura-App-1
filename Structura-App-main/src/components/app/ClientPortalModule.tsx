import React, { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  FileText,
  FolderKanban,
  MessageSquare,
  Receipt,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import { useCurrency } from '../../context/CurrencyContext';
import type {
  CalendarEvent,
  Client,
  Invoice,
  OnboardingSubmission,
  Project,
  TaskItem,
} from '../../types/database';
import { StatusText } from '../ui/StructuraMark';
import { formatDateRange } from './WorkFields';

export function ClientPortalOverview({ onNavigateTab }: { onNavigateTab: (tab: string) => void }) {
  const { formatMoney, formatIn, convert, currency: displayCurrency } = useCurrency();
  const money = (n: number, from = 'NGN') => formatMoney(n, from, { compact: true });
  const moneyFull = (n: number, from = 'NGN') => formatMoney(n, from);
  const { session } = useAuth();
  const wsId = session?.activeWorkspace.id;

  const [client, setClient] = useState<Client | null>(null);
  const [onboarding, setOnboarding] = useState<OnboardingSubmission | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);

  useEffect(() => {
    if (!wsId) return;
    Promise.allSettled([
      apiRequest<{ clients: Client[] }>('/api/clients', {}, wsId),
      apiRequest<{ submissions: OnboardingSubmission[] }>('/api/onboarding', {}, wsId),
      apiRequest<{ projects: Project[] }>('/api/projects', {}, wsId),
      apiRequest<{ tasks: TaskItem[] }>('/api/tasks', {}, wsId),
      apiRequest<{ invoices: Invoice[] }>('/api/invoices', {}, wsId),
      apiRequest<{ events: CalendarEvent[] }>('/api/calendar', {}, wsId),
    ]).then(([c, o, p, t, i, e]) => {
      if (c.status === 'fulfilled') setClient(c.value.clients[0] || null);
      if (o.status === 'fulfilled') setOnboarding(o.value.submissions[0] || null);
      if (p.status === 'fulfilled') setProjects(p.value.projects);
      if (t.status === 'fulfilled') setTasks(t.value.tasks);
      if (i.status === 'fulfilled') setInvoices(i.value.invoices);
      if (e.status === 'fulfilled') setEvents(e.value.events);
    });
  }, [wsId]);

  const totalBilled = invoices.reduce((s, x) => s + convert(x.totalAmount, x.currency, 'NGN'), 0);
  const completedTasks = tasks.filter((t) => t.status === 'completed').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#8F2246] dark:text-[#D6B08A] truncate">
            Client Portal · {session?.activeWorkspace.name}
          </p>
          <h1 className="mt-1 text-2xl sm:text-[28px] font-semibold tracking-tight text-[#1F0A12] dark:text-[#F8EFF2] truncate">
            {client?.businessName || session?.user.fullName}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => onNavigateTab('chat')}
          className="px-4 py-2.5 text-xs sm:text-sm font-semibold btn-ink rounded-full inline-flex items-center gap-2 shrink-0 self-start sm:self-auto"
        >
          <MessageSquare className="w-4 h-4" />
          <span>Message Team</span>
        </button>
      </div>

      {/* Bigger Pastel Summary Boxes */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigateTab('billing')}
          className="section-sage p-5 flex items-center gap-3.5 text-left hover:-translate-y-0.5 transition-all"
        >
          <span className="w-10 h-10 rounded-2xl bg-white/85 dark:bg-[#1B3A2A] text-[#1D7A4E] dark:text-[#7CE0AD] flex items-center justify-center shrink-0">
            <Receipt className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs text-[#3F6B54] dark:text-[#A5D9BE]">Billed</p>
            <p className="text-lg font-bold text-[#143D29] dark:text-[#F0FBF5] tabular-nums truncate">
              {money(totalBilled)}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('projects')}
          className="section-lavender p-5 flex items-center gap-3.5 text-left hover:-translate-y-0.5 transition-all"
        >
          <span className="w-10 h-10 rounded-2xl bg-white/85 dark:bg-[#2F214C] text-[#6842B5] dark:text-[#CBB5F7] flex items-center justify-center shrink-0">
            <FolderKanban className="w-5 h-5" />
          </span>
          <div>
            <p className="text-xs text-[#5A477D] dark:text-[#C4B5E3]">Projects</p>
            <p className="text-lg font-bold text-[#251547] dark:text-[#F6F2FF] tabular-nums">
              {projects.length}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('tasks')}
          className="section-apricot p-5 flex items-center gap-3.5 text-left hover:-translate-y-0.5 transition-all"
        >
          <span className="w-10 h-10 rounded-2xl bg-white/85 dark:bg-[#3A2414] text-[#B86117] dark:text-[#F5B97C] flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </span>
          <div>
            <p className="text-xs text-[#7A4B22] dark:text-[#E2BA94]">Tasks Done</p>
            <p className="text-lg font-bold text-[#472509] dark:text-[#FFF4E8] tabular-nums">
              {completedTasks}/{tasks.length}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('calendar')}
          className="section-rose p-5 flex items-center gap-3.5 text-left hover:-translate-y-0.5 transition-all"
        >
          <span className="w-10 h-10 rounded-2xl bg-white/85 dark:bg-[#3F1929] text-[#B42348] dark:text-[#F8B4C6] flex items-center justify-center shrink-0">
            <Calendar className="w-5 h-5" />
          </span>
          <div>
            <p className="text-xs text-[#7D4B5A] dark:text-[#D9B4C0]">Meetings</p>
            <p className="text-lg font-bold text-[#2E0B18] dark:text-[#F8EFF2] tabular-nums">
              {events.length}
            </p>
          </div>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-5">
        <div className="bento-card p-6 min-w-0">
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#E8E8EE] dark:border-[#3E1A28]">
            <h2 className="text-base sm:text-lg font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
              Active Projects
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('projects')}
              className="text-xs font-semibold text-[#8F2246] dark:text-[#D6B08A] hover:underline inline-flex items-center gap-1"
            >
              <span>All projects</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="divide-y divide-[#EFEFF3] dark:divide-[#3B1826]">
            {projects.map((p) => (
              <div key={p.id} className="py-4 space-y-2.5">
                <div className="flex justify-between items-center gap-3">
                  <p className="font-semibold text-sm sm:text-base text-[#2E0B18] dark:text-[#F8EFF2] truncate">
                    {p.name}
                  </p>
                  <span className="font-mono text-xs font-semibold text-[#1D7A4E] dark:text-[#7CE0AD] tabular-nums shrink-0">
                    {p.progress}%
                  </span>
                </div>
                <div className="h-2 bg-[#ECECF1] dark:bg-[#391826] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#1D7A4E] rounded-full"
                    style={{ width: `${p.progress}%` }}
                  />
                </div>
                <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] font-mono">
                  Due {formatDateRange(p.startDate, p.deadline)}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-5 min-w-0">
          <div className="section-lavender p-6">
            <div className="flex items-center justify-between pb-3 border-b border-black/5 dark:border-white/10">
              <h2 className="text-base font-semibold text-[#251547] dark:text-[#F6F2FF]">
                Onboarding
              </h2>
              <FileText className="w-5 h-5 text-[#6842B5] dark:text-[#CBB5F7]" />
            </div>
            {onboarding ? (
              <div className="mt-4 space-y-2.5 text-sm">
                <StatusText
                  label={onboarding.status.replace('_', ' ')}
                  tone={onboarding.status === 'approved' ? 'success' : 'warning'}
                />
                <p className="text-[#251547] dark:text-[#F6F2FF] text-sm leading-relaxed">
                  {onboarding.responses.primaryGoals}
                </p>
              </div>
            ) : (
              <p className="mt-4 text-sm text-[#5A477D] dark:text-[#C4B5E3]">
                Onboarding synced.
              </p>
            )}
          </div>

          <div className="bento-card p-6">
            <div className="flex items-center justify-between pb-3 border-b border-[#E8E8EE] dark:border-[#3E1A28]">
              <h2 className="text-base font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                Invoices
              </h2>
              <button
                type="button"
                onClick={() => onNavigateTab('billing')}
                className="text-xs font-semibold text-[#8F2246] dark:text-[#D6B08A] hover:underline"
              >
                View all
              </button>
            </div>
            <div className="divide-y divide-[#EFEFF3] dark:divide-[#3B1826]">
              {invoices.slice(0, 3).map((inv) => (
                <div key={inv.id} className="py-3.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-xs sm:text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2] truncate">
                      {inv.invoiceNumber}
                    </p>
                    <p className="text-xs text-[#70555E] dark:text-[#C2A4AE]">Due {inv.dueDate}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2] tabular-nums">
                      {moneyFull(inv.totalAmount, inv.currency)}
                    </p>
                    <StatusText
                      label={inv.status}
                      tone={inv.status === 'paid' ? 'success' : 'info'}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
