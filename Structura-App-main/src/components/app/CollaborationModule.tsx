import React, { useEffect, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Video,
} from 'lucide-react';
import avatarAdmin from '../../assets/images/avatar_admin_user_1795368211943.jpg';
import avatarClient from '../../assets/images/avatar_client_exec_1795368212225.jpg';
import avatarTeam from '../../assets/images/avatar_team_member_1795368211947.jpg';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import type { CalendarEvent, ChatMessage, Client, Conversation } from '../../types/database';
import { OptionPills, SegmentedTabs, SlideOverDrawer } from '../ui/StructuraMark';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Local YYYY-MM-DD for a date (calendar events are stored as local "YYYY-MM-DDTHH:mm"). */
function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addDays(d: Date, n: number): Date {
  const next = new Date(d);
  next.setDate(next.getDate() + n);
  return next;
}

function startOfWeek(d: Date): Date {
  const s = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  s.setDate(s.getDate() - s.getDay());
  return s;
}

/** Default new-event slot: tomorrow 10:00–10:45. */
function defaultEventTimes() {
  const day = ymd(addDays(new Date(), 1));
  return { startAt: `${day}T10:00`, endAt: `${day}T10:45` };
}

const TIMELINE_PALETTE = [
  {
    card: 'bg-[#EEF8F2] border-[#CFE8D9] dark:bg-[#13251C] dark:border-[#244735]',
    title: 'text-[#14472F] dark:text-[#A4EBC6]',
    pill: 'bg-white/90 text-[#1D7A4E] dark:bg-[#1D3C2C] dark:text-[#7CE0AD]',
    iconBg: 'bg-white text-[#1D7A4E] dark:bg-[#1D3C2C] dark:text-[#7CE0AD]',
  },
  {
    card: 'bg-[#FEF4E8] border-[#F3DAC0] dark:bg-[#291B11] dark:border-[#4D321E]',
    title: 'text-[#7A3B0E] dark:text-[#F8C894]',
    pill: 'bg-white/90 text-[#B86117] dark:bg-[#3E2716] dark:text-[#F5B97C]',
    iconBg: 'bg-white text-[#B86117] dark:bg-[#3E2716] dark:text-[#F5B97C]',
  },
  {
    card: 'bg-[#F4F0FD] border-[#DFD5F6] dark:bg-[#1F1532] dark:border-[#3C2A5D]',
    title: 'text-[#3D2275] dark:text-[#D5C2FB]',
    pill: 'bg-white/90 text-[#6842B5] dark:bg-[#312152] dark:text-[#CBB5F7]',
    iconBg: 'bg-white text-[#6842B5] dark:bg-[#312152] dark:text-[#CBB5F7]',
  },
  {
    card: 'bg-[#FDF0F3] border-[#F1D0DA] dark:bg-[#2D121D] dark:border-[#532236]',
    title: 'text-[#6F1634] dark:text-[#F7BDD0]',
    pill: 'bg-white/90 text-[#9E244D] dark:bg-[#431A2A] dark:text-[#F4B4C8]',
    iconBg: 'bg-white text-[#9E244D] dark:bg-[#431A2A] dark:text-[#F4B4C8]',
  },
];

function formatTime12h(iso: string): string {
  const timePart = iso.slice(11, 16);
  if (!timePart || !timePart.includes(':')) return '10:00 AM';
  const [hStr, mStr] = timePart.split(':');
  const h = Number(hStr);
  if (Number.isNaN(h)) return '10:00 AM';
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${mStr} ${suffix}`;
}

export function ChatModule() {
  const { session } = useAuth();
  const wsId = session?.activeWorkspace.id;

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [activeConvId, setActiveConvId] = useState<string>('');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');

  const load = async () => {
    if (!wsId) return;
    const data = await apiRequest<{ conversations: Conversation[]; messages: ChatMessage[] }>(
      '/api/chat',
      {},
      wsId
    );
    setConversations(data.conversations);
    setMessages(data.messages);
    if (!activeConvId && data.conversations.length > 0) {
      setActiveConvId(data.conversations[0].id);
    }
  };

  useEffect(() => {
    void load();
  }, [wsId]);

  const activeConv = conversations.find((c) => c.id === activeConvId);
  const threadMessages = messages.filter(
    (m) =>
      m.conversationId === activeConvId &&
      (!search || m.body.toLowerCase().includes(search.toLowerCase()))
  );

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsId || !activeConvId || !draft.trim()) return;
    await apiRequest(
      '/api/chat/messages',
      { method: 'POST', body: JSON.stringify({ conversationId: activeConvId, body: draft }) },
      wsId
    );
    setDraft('');
    await load();
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#1F0A12] dark:text-[#F8EFF2]">
          Messages
        </h1>
        <p className="text-xs sm:text-sm text-[#70555E] dark:text-[#C2A4AE] mt-0.5 tabular-nums">
          {conversations.length} active channels
        </p>
      </div>

      {/* Mobile Horizontal Channel Pill Switcher */}
      <div className="lg:hidden space-y-2.5">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search messages..."
          className="w-full px-4 py-2 text-sm rounded-full input-surface"
        />
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {conversations.map((c) => {
            const active = activeConvId === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setActiveConvId(c.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'nav-pill-active'
                    : 'bento-card text-[#70555E] dark:text-[#C2A4AE]'
                }`}
              >
                {c.title}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 bento-card overflow-hidden min-h-[500px] sm:min-h-[580px]">
        <div className="hidden lg:flex lg:col-span-4 border-r border-[#E8E8EE] dark:border-[#3E1A28] flex-col bg-[#F7F7FA]/60 dark:bg-[#1E0B13]">
          <div className="p-4 border-b border-[#E8E8EE] dark:border-[#3E1A28]">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search channels..."
              className="w-full px-4 py-2 text-sm rounded-full input-surface"
            />
          </div>
          <div className="p-3 space-y-2 flex-1 overflow-y-auto">
            {conversations.map((c) => {
              const active = activeConvId === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveConvId(c.id)}
                  className={`w-full text-left px-4 py-3.5 rounded-2xl transition-all ${
                    active
                      ? 'bg-white dark:bg-[#321320] shadow-xs border border-[#E8E8EE] dark:border-[#522135]'
                      : 'hover:bg-white/70 dark:hover:bg-[#2A101B]'
                  }`}
                >
                  <span
                    className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide ${
                      c.channelType === 'client'
                        ? 'bg-[#EEF8F2] text-[#1D7A4E] dark:bg-[#132C20] dark:text-[#7CE0AD]'
                        : 'bg-[#F4F0FD] text-[#6842B5] dark:bg-[#24183B] dark:text-[#CBB5F7]'
                    }`}
                  >
                    {c.channelType}
                  </span>
                  <p className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mt-1.5 truncate">
                    {c.title}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-8 flex flex-col min-w-0">
          <div className="px-5 sm:px-6 py-4 border-b border-[#E8E8EE] dark:border-[#3E1A28] flex items-center justify-between bg-white dark:bg-[#230D16]">
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-semibold text-[#2E0B18] dark:text-[#F8EFF2] truncate">
                {activeConv?.title || 'Select a channel'}
              </h2>
              <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] truncate">
                {activeConv?.channelType === 'internal' ? 'Internal team' : 'Client thread'}
              </p>
            </div>
          </div>

          <div className="flex-1 p-5 space-y-4 overflow-y-auto bg-[#F7F7FA]/60 dark:bg-[#17080E]">
            {threadMessages.map((m) => {
              const isMe = m.senderId === session?.user.id;
              return (
                <div key={m.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                  <div className="text-[11px] font-medium text-[#7E636C] dark:text-[#C2A4AE] mb-1">
                    {m.senderName} · <span className="font-mono">{m.createdAt.slice(11, 16)}</span>
                  </div>
                  <div
                    className={`max-w-[85%] sm:max-w-lg rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      isMe
                        ? 'btn-ink'
                        : 'bg-white dark:bg-[#28101A] border border-[#ECECF1] dark:border-[#3E1A28] text-[#2E0B18] dark:text-[#F8EFF2]'
                    }`}
                  >
                    <p>{m.body}</p>
                    {m.attachmentName && (
                      <p className="mt-1.5 text-xs font-mono opacity-80">
                        Attachment: {m.attachmentName}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <form
            onSubmit={handleSend}
            className="p-3.5 sm:p-4 border-t border-[#E8E8EE] dark:border-[#3E1A28] flex gap-2 bg-white dark:bg-[#230D16]"
          >
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Write a message..."
              className="flex-1 min-w-0 px-4 py-2.5 text-sm rounded-full input-surface"
            />
            <button
              type="submit"
              className="px-4 sm:px-5 py-2.5 text-xs sm:text-sm font-semibold btn-ink rounded-full inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export function CalendarModule() {
  const { session } = useAuth();
  const wsId = session?.activeWorkspace.id;

  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [view, setView] = useState<'timeline' | 'month'>('timeline');
  const [selectedDay, setSelectedDay] = useState<string>('all');
  const [cursor, setCursor] = useState<Date>(() => new Date());
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState({
    title: '',
    eventType: 'meeting' as CalendarEvent['eventType'],
    ...defaultEventTimes(),
    clientId: '',
    locationOrLink: 'https://meet.structura.ng/sync',
    notes: '',
  });

  const load = async () => {
    if (!wsId) return;
    const [eRes, cRes] = await Promise.all([
      apiRequest<{ events: CalendarEvent[] }>('/api/calendar', {}, wsId),
      apiRequest<{ clients: Client[] }>('/api/clients', {}, wsId),
    ]);
    setEvents(eRes.events);
    setClients(cRes.clients);
  };

  useEffect(() => {
    void load();
  }, [wsId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsId) return;
    await apiRequest('/api/calendar', { method: 'POST', body: JSON.stringify(form) }, wsId);
    setShowNew(false);
    setForm({
      title: '',
      eventType: 'meeting',
      ...defaultEventTimes(),
      clientId: '',
      locationOrLink: 'https://meet.structura.ng/sync',
      notes: '',
    });
    await load();
  };

  const handleDelete = async (id: string) => {
    if (!wsId) return;
    await apiRequest(`/api/calendar/${id}`, { method: 'DELETE' }, wsId);
    await load();
  };

  const clientName = (id?: string) => clients.find((c) => c.id === id)?.businessName || 'Internal team';

  const meetingCount = events.filter(
    (e) => e.eventType === 'meeting' || e.eventType === 'client_booking'
  ).length;
  const deadlineCount = events.filter(
    (e) => e.eventType === 'project_milestone' || e.eventType === 'task_deadline'
  ).length;

  const sortedEvents = events.slice().sort((a, b) => a.startAt.localeCompare(b.startAt));
  const filteredTimeline =
    selectedDay === 'all'
      ? sortedEvents
      : sortedEvents.filter((ev) => ev.startAt.startsWith(selectedDay));
  const nowKey = ymd(new Date()) + 'T' + new Date().toTimeString().slice(0, 5);
  const nextEvent = sortedEvents.find((ev) => ev.startAt >= nowKey) || sortedEvents[sortedEvents.length - 1];

  const todayKey = ymd(new Date());
  const weekStart = startOfWeek(cursor);
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(weekStart, i);
    return { day: DAY_NAMES[d.getDay()], num: String(d.getDate()), date: ymd(d) };
  });
  const monthLabel = cursor.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const weekLabel = (() => {
    const end = addDays(weekStart, 6);
    const f = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    return `${f(weekStart)} – ${f(end)} ${end.getFullYear()}`;
  })();
  const monthFirst = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
  const monthKey = ymd(monthFirst).slice(0, 7);
  const monthEventCount = events.filter((e) => e.startAt.startsWith(monthKey)).length;
  const shift = (dir: -1 | 1) => {
    setSelectedDay('all');
    setCursor((c) =>
      view === 'month' ? new Date(c.getFullYear(), c.getMonth() + dir, 1) : addDays(c, dir * 7)
    );
  };
  const goToday = () => {
    setSelectedDay('all');
    setCursor(new Date());
  };
  const openNewOn = (date: string) => {
    setForm((f) => ({ ...f, startAt: `${date}T10:00`, endAt: `${date}T10:45` }));
    setShowNew(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#1F0A12] dark:text-[#F8EFF2]">
            Schedule
          </h1>
          <p className="text-sm text-[#70555E] dark:text-[#C2A4AE] mt-0.5 tabular-nums">
            {monthLabel} · {meetingCount} meetings · {deadlineCount} milestones
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <SegmentedTabs
            value={view}
            onChange={setView}
            items={[
              { value: 'timeline', label: 'Timeline', tone: 'lavender' },
              { value: 'month', label: 'Month', tone: 'sage' },
            ]}
          />
          <button
            type="button"
            onClick={() => setShowNew(true)}
            className="px-4 py-2 text-xs sm:text-sm font-semibold btn-ink rounded-full inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>New Event</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-6 items-start">
        <div className="space-y-5 min-w-0">
          <div className="bento-card p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarIcon className="w-4 h-4 text-[#8F2246] dark:text-[#D6B08A]" />
                <span className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2] tabular-nums">
                  {weekLabel}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => shift(-1)}
                  aria-label="Previous week"
                  className="w-8 h-8 rounded-full text-[#7E636C] hover:bg-[#F7F7FA] dark:hover:bg-[#321420] inline-flex items-center justify-center"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={goToday}
                  className="px-3 py-1 rounded-full text-xs font-semibold text-[#7E636C] hover:bg-[#F7F7FA] dark:hover:bg-[#321420]"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => shift(1)}
                  aria-label="Next week"
                  className="w-8 h-8 rounded-full text-[#7E636C] hover:bg-[#F7F7FA] dark:hover:bg-[#321420] inline-flex items-center justify-center"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              <button
                type="button"
                onClick={() => setSelectedDay('all')}
                className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                  selectedDay === 'all'
                    ? 'bg-[#FDF0F3] text-[#8F2246] dark:bg-[#351422] dark:text-[#D6B08A]'
                    : 'text-[#7E636C] hover:bg-[#F7F7FA] dark:hover:bg-[#321420]'
                }`}
              >
                All ({sortedEvents.length})
              </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 sm:gap-2">
              {weekDays.map((w) => {
                const isActive = selectedDay === w.date;
                const isToday = w.date === todayKey;
                const hasEvents = events.some((ev) => ev.startAt.startsWith(w.date));
                return (
                  <button
                    key={w.date}
                    type="button"
                    onClick={() => setSelectedDay(isActive ? 'all' : w.date)}
                    className="py-2 rounded-2xl flex flex-col items-center gap-1.5 hover:bg-[#F7F7FA] dark:hover:bg-[#2E131E] transition-colors"
                  >
                    <span className="text-[11px] font-medium text-[#7E636C] dark:text-[#C2A4AE]">
                      {w.day}
                    </span>
                    <span
                      className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-semibold tabular-nums transition-all ${
                        isActive
                          ? 'nav-pill-active'
                          : isToday
                            ? 'ring-1 ring-[#8F2246] text-[#8F2246] dark:ring-[#D6B08A] dark:text-[#D6B08A]'
                            : 'text-[#2E0B18] dark:text-[#F8EFF2]'
                      }`}
                    >
                      {w.num}
                    </span>
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        hasEvents ? 'bg-[#8F2246] dark:bg-[#D6B08A]' : 'bg-transparent'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {view === 'timeline' ? (
            <div className="bento-card p-5 sm:p-6 space-y-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                    {selectedDay === 'all' ? 'Upcoming Schedule' : `Schedule · ${selectedDay}`}
                  </h2>
                  <span className="px-2 py-0.5 rounded-full bg-[#FDF0F3] text-[#8F2246] dark:bg-[#351B28] dark:text-[#F0B4C8] text-xs font-semibold tabular-nums">
                    {filteredTimeline.length}
                  </span>
                </div>
                <span className="text-xs text-[#7E636C] dark:text-[#C2A4AE]">WAT</span>
              </div>

              {filteredTimeline.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <p className="text-sm font-medium text-[#2E0B18] dark:text-[#F8EFF2]">
                    Clear schedule on this day
                  </p>
                  <button
                    type="button"
                    onClick={() => setSelectedDay('all')}
                    className="text-xs font-semibold text-[#8F2246] dark:text-[#D6B08A] hover:underline"
                  >
                    Show all sessions
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredTimeline.map((ev, idx) => {
                    const palette = TIMELINE_PALETTE[idx % TIMELINE_PALETTE.length];
                    const timeLabel = formatTime12h(ev.startAt);
                    const dateShort = ev.startAt.slice(5, 10);

                    return (
                      <div key={ev.id} className="grid grid-cols-1 sm:grid-cols-[84px_1fr] gap-2 sm:gap-4 items-start">
                        <div className="pt-1 sm:pt-3 flex sm:flex-col items-center sm:items-start gap-2 sm:gap-0.5 text-xs font-medium text-[#7E636C] dark:text-[#C2A4AE] tabular-nums">
                          <span className="font-semibold text-[#4D2231] dark:text-[#DEC8CF]">
                            {timeLabel}
                          </span>
                          <span className="text-[11px]">{dateShort}</span>
                        </div>

                        <div className={`rounded-3xl p-4 sm:p-5 border space-y-3 ${palette.card}`}>
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3 min-w-0">
                              <div className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 ${palette.iconBg}`}>
                                <Video className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <h3 className={`text-sm sm:text-base font-semibold leading-snug ${palette.title}`}>
                                  {ev.title}
                                </h3>
                                <p className="text-xs text-[#6D4D57] dark:text-[#CAAEB8] mt-0.5">
                                  {clientName(ev.clientId)} ·{' '}
                                  <span className="capitalize">{ev.eventType.replace('_', ' ')}</span>
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold tabular-nums ${palette.pill}`}>
                                <Clock className="w-3 h-3" />
                                {timeLabel}
                              </span>
                              {session?.activeMembership.roleKey !== 'client' && (
                                <button
                                  type="button"
                                  onClick={() => void handleDelete(ev.id)}
                                  className="p-1.5 rounded-xl text-[#7E636C] hover:text-[#B42348] hover:bg-white/70 dark:hover:bg-black/20 transition-colors"
                                  aria-label="Delete event"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                            <div className="flex items-center -space-x-2">
                              <img src={avatarAdmin} alt="Attendee" className="w-7 h-7 rounded-full object-cover ring-2 ring-white dark:ring-[#230D16]" />
                              <img src={avatarTeam} alt="Attendee" className="w-7 h-7 rounded-full object-cover ring-2 ring-white dark:ring-[#230D16]" />
                              <img src={avatarClient} alt="Attendee" className="w-7 h-7 rounded-full object-cover ring-2 ring-white dark:ring-[#230D16]" />
                              <button
                                type="button"
                                onClick={() => setShowNew(true)}
                                className="w-7 h-7 rounded-full btn-ink text-xs font-semibold flex items-center justify-center ring-2 ring-white dark:ring-[#230D16]"
                                title="Schedule follow-up"
                              >
                                +
                              </button>
                            </div>

                            {ev.locationOrLink && (
                              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/90 dark:bg-[#1B0A11]/80 text-[11px] font-medium text-[#583340] dark:text-[#DEC8CF] max-w-full truncate">
                                <ExternalLink className="w-3 h-3 shrink-0 text-[#8F2246] dark:text-[#D6B08A]" />
                                <span className="truncate max-w-[200px]">{ev.locationOrLink}</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="bento-card p-4 sm:p-6 overflow-x-auto no-scrollbar">
              <div className="flex items-center justify-between gap-2 mb-4 min-w-[620px]">
                <p className="font-display text-base font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                  {monthLabel}
                  <span className="ml-2 text-xs font-medium text-[#7E636C] tabular-nums">
                    {monthEventCount} event{monthEventCount === 1 ? '' : 's'}
                  </span>
                </p>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => shift(-1)}
                    aria-label="Previous month"
                    className="w-8 h-8 rounded-full text-[#7E636C] hover:bg-[#F7F7FA] dark:hover:bg-[#321420] inline-flex items-center justify-center"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={goToday}
                    className="px-3 py-1 rounded-full text-xs font-semibold text-[#7E636C] hover:bg-[#F7F7FA] dark:hover:bg-[#321420]"
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={() => shift(1)}
                    aria-label="Next month"
                    className="w-8 h-8 rounded-full text-[#7E636C] hover:bg-[#F7F7FA] dark:hover:bg-[#321420] inline-flex items-center justify-center"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-7 gap-2 text-xs min-w-[620px]">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                  <div key={d} className="font-semibold text-[#7E636C] dark:text-[#C2A4AE] py-1 text-center">
                    {d}
                  </div>
                ))}
                {Array.from({ length: monthFirst.getDay() }, (_, idx) => (
                  <div key={`pad-${idx}`} aria-hidden="true" />
                ))}
                {Array.from({ length: daysInMonth }, (_, idx) => {
                  const day = idx + 1;
                  const dateStr = `${monthKey}-${String(day).padStart(2, '0')}`;
                  const dayEvents = events.filter((e) => e.startAt.startsWith(dateStr));
                  const isToday = dateStr === todayKey;
                  return (
                    <div
                      key={day}
                      role="button"
                      tabIndex={0}
                      onClick={() => openNewOn(dateStr)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openNewOn(dateStr);
                        }
                      }}
                      title="Add an event on this day"
                      className={`min-h-[84px] border rounded-2xl p-2 bg-[#F7F7FA] dark:bg-[#1C0A11] cursor-pointer hover:border-[#8F2246]/40 transition-colors ${
                        isToday ? 'border-[#8F2246] dark:border-[#D6B08A]' : 'border-[#E8E8EE] dark:border-[#3E1A28]'
                      }`}
                    >
                      <span className={`font-mono text-xs font-semibold tabular-nums ${isToday ? 'text-[#8F2246] dark:text-[#D6B08A]' : 'text-[#2E0B18] dark:text-[#F8EFF2]'}`}>
                        {day}
                      </span>
                      <div className="mt-1.5 space-y-1">
                        {dayEvents.map((ev) => (
                          <div
                            key={ev.id}
                            className="text-[11px] font-medium bg-[#F4F0FD] text-[#6842B5] dark:bg-[#24183B] dark:text-[#CBB5F7] px-1.5 py-0.5 rounded-md truncate"
                          >
                            {ev.title}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <aside className="space-y-5 xl:sticky xl:top-24 min-w-0">
          <div className="section-lavender p-5 space-y-3.5">
            <div className="w-9 h-9 rounded-2xl bg-white dark:bg-[#2F214C] text-[#6842B5] dark:text-[#CBB5F7] flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <p className="text-base font-semibold text-[#251547] dark:text-[#F6F2FF]">
                Schedule pulse
              </p>
              <p className="text-xs text-[#5A477D] dark:text-[#C4B5E3] mt-0.5">
                {meetingCount} meetings · {deadlineCount} milestones
              </p>
            </div>
            <div className="flex items-center gap-1.5 pt-1">
              {[1, 2, 3, 4, 5].map((seg) => (
                <div
                  key={seg}
                  className={`h-2 flex-1 rounded-full ${
                    seg <= 4 ? 'bg-[#6842B5]' : 'bg-white/80 dark:bg-white/15'
                  }`}
                />
              ))}
            </div>
          </div>

          {nextEvent && (
            <div className="section-sage p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="px-2.5 py-1 rounded-full bg-white/85 dark:bg-[#1B3A2A] text-[#1D7A4E] dark:text-[#7CE0AD] text-[11px] font-semibold">
                  Up Next
                </span>
                <span className="text-xs font-medium text-[#3F6B54] dark:text-[#A5D9BE] tabular-nums">
                  {formatTime12h(nextEvent.startAt)}
                </span>
              </div>
              <div>
                <h3 className="text-base font-semibold text-[#143D29] dark:text-[#F0FBF5]">
                  {nextEvent.title}
                </h3>
                <p className="text-xs text-[#3F6B54] dark:text-[#A5D9BE] mt-1">
                  {clientName(nextEvent.clientId)} · {nextEvent.startAt.slice(0, 10)}
                </p>
              </div>
              <div className="rounded-xl bg-white/80 dark:bg-[#1B3A2A] px-3 py-2 text-xs font-mono text-[#1D7A4E] dark:text-[#7CE0AD] truncate">
                {nextEvent.locationOrLink}
              </div>
            </div>
          )}
        </aside>
      </div>

      <SlideOverDrawer
        open={showNew}
        onClose={() => setShowNew(false)}
        title="Schedule Event"
        subtitle="Add a client call or milestone"
        icon={Video}
        tone="lavender"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setShowNew(false)}
              className="px-4 py-2 text-sm font-medium bento-soft rounded-full"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="new-event-form"
              className="px-5 py-2 text-sm font-semibold btn-ink rounded-full"
            >
              Save Event
            </button>
          </div>
        }
      >
        <form id="new-event-form" onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
              Event Title
            </label>
            <input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. PayFlow Weekly Sync"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
              Type
            </label>
            <OptionPills
              value={form.eventType}
              onChange={(eventType) => setForm({ ...form, eventType })}
              columns={2}
              items={[
                { value: 'meeting', label: 'Team Meeting', tone: 'sky' },
                { value: 'client_booking', label: 'Client Booking', tone: 'sage' },
                { value: 'project_milestone', label: 'Milestone', tone: 'lavender' },
                { value: 'task_deadline', label: 'Deadline', tone: 'rose' },
              ]}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
                Start Time (WAT)
              </label>
              <input
                type="datetime-local"
                value={form.startAt}
                onChange={(e) => setForm({ ...form, startAt: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
                Client
              </label>
              <select
                value={form.clientId}
                onChange={(e) => setForm({ ...form, clientId: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
              >
                <option value="">Internal</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.businessName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                Meeting Link / Location
              </label>
              <div className="flex items-center gap-1">
                {[
                  ['Meet', 'https://meet.structura.ng/sync'],
                  ['VI Office', 'Victoria Island, Lagos'],
                  ['Zoom', 'https://zoom.us/j/structura'],
                ].map(([lbl, loc]) => (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => setForm({ ...form, locationOrLink: loc })}
                    className="px-2 py-0.5 text-[11px] font-semibold rounded-full bg-[#F7F7FA] text-[#6E4B3A] dark:bg-[#301E17] dark:text-[#E5CEBE]"
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
            <input
              value={form.locationOrLink}
              onChange={(e) => setForm({ ...form, locationOrLink: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
            />
          </div>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
