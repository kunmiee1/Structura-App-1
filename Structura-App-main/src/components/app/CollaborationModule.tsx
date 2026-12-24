import React, { useEffect, useState } from 'react';
import {
  Calendar as CalendarIcon,
  Check,
  Hash,
  Lock,
  MessageSquarePlus,
  Paperclip,
  Users,
  X,
  ChevronLeft,
  Loader2,
  Pencil,
  RefreshCw,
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
import type { CalendarEvent, ChatMessage, Client, Conversation, Profile } from '../../types/database';
import { startGoogleConnect, useGoogleIntegration } from './GoogleCalendarIntegration';
import { OptionPills, SegmentedTabs, SlideOverDrawer } from '../ui/StructuraMark';
import { uploadWorkspaceFile } from '../../lib/fileUpload';
import { FilePreviewModal } from './FilePreview';

/** Short name of this device's time zone, e.g. "GMT+1" or "EST". */
const LOCAL_TZ_LABEL = (() => {
  try {
    return (
      new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' })
        .formatToParts(new Date())
        .find((p) => p.type === 'timeZoneName')?.value || ''
    );
  } catch {
    return '';
  }
})();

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

interface ChatPerson {
  id: string;
  fullName: string;
  email?: string;
  avatarUrl?: string;
  jobTitle?: string;
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
}

function Avatar({ person, size = 'w-8 h-8' }: { person?: ChatPerson; size?: string }) {
  if (person?.avatarUrl) {
    return (
      <img
        src={person.avatarUrl}
        alt=""
        referrerPolicy="no-referrer"
        className={`${size} rounded-full object-cover shrink-0`}
      />
    );
  }
  return (
    <span
      className={`${size} rounded-full shrink-0 bg-[#F4F0FD] dark:bg-[#24183B] text-[#6842B5] dark:text-[#CBB5F7] text-[11px] font-semibold flex items-center justify-center`}
    >
      {initials(person?.fullName || '?')}
    </span>
  );
}

function timeLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(11, 16);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString([], { day: 'numeric', month: 'short' }) +
        ' · ' +
        d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function ChatModule() {
  const { session } = useAuth();
  const wsId = session?.activeWorkspace.id;
  const me = session?.user.id || '';
  const isClient = session?.activeMembership.roleKey === 'client';

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [people, setPeople] = useState<ChatPerson[]>([]);
  const [activeConvId, setActiveConvId] = useState<string>('');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [attachment, setAttachment] = useState<File | null>(null);
  const [uploadPct, setUploadPct] = useState(0);
  const [previewFile, setPreviewFile] = useState<{ id: string; name: string } | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [peopleSearch, setPeopleSearch] = useState('');
  const [groupName, setGroupName] = useState('');
  const [mobileThread, setMobileThread] = useState(false);
  const threadEndRef = React.useRef<HTMLDivElement>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const load = React.useCallback(async () => {
    if (!wsId) return;
    const data = await apiRequest<{
      conversations: Conversation[];
      messages: ChatMessage[];
      people?: ChatPerson[];
    }>('/api/chat', {}, wsId);
    setConversations(data.conversations);
    setMessages(data.messages);
    setPeople(data.people || []);
    setActiveConvId((prev) => {
      const wanted = sessionStorage.getItem('structura_open_chat');
      if (wanted && data.conversations.some((c) => c.id === wanted)) {
        sessionStorage.removeItem('structura_open_chat');
        setMobileThread(true);
        return wanted;
      }
      if (prev && data.conversations.some((c) => c.id === prev)) return prev;
      return data.conversations[0]?.id || '';
    });
  }, [wsId]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 10000);
    const onOpen = () => void load();
    window.addEventListener('structura:open-chat', onOpen);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('structura:open-chat', onOpen);
    };
  }, [load]);

  const personById = (id?: string) => people.find((p) => p.id === id);

  const directTitle = (c: Conversation) => {
    const others = (c.memberIds || []).filter((id) => id !== me);
    if (others.length === 1) return personById(others[0])?.fullName || c.title || 'Private chat';
    if (c.title) return c.title;
    return others.map((id) => personById(id)?.fullName.split(' ')[0] || 'Teammate').join(', ');
  };
  const convTitle = (c: Conversation) => (c.channelType === 'direct' ? directTitle(c) : c.title);

  const unreadFor = (convId: string) =>
    messages.filter((m) => m.conversationId === convId && m.senderId !== me && !m.readBy.includes(me)).length;

  const lastMessage = (convId: string) => {
    let last: ChatMessage | undefined;
    for (const m of messages) if (m.conversationId === convId) last = m;
    return last;
  };

  const activeConv = conversations.find((c) => c.id === activeConvId);
  const activeUnread = activeConv ? unreadFor(activeConv.id) : 0;

  // Mark the open conversation as read.
  useEffect(() => {
    if (!wsId || !activeConvId || activeUnread === 0) return;
    setMessages((prev) =>
      prev.map((m) =>
        m.conversationId === activeConvId && !m.readBy.includes(me) ? { ...m, readBy: [...m.readBy, me] } : m
      )
    );
    void apiRequest(`/api/chat/${activeConvId}/read`, { method: 'POST' }, wsId).catch(() => undefined);
  }, [activeConvId, activeUnread, wsId, me]);

  const threadMessages = messages.filter(
    (m) =>
      m.conversationId === activeConvId &&
      (!search || m.body.toLowerCase().includes(search.toLowerCase()) || m.senderName.toLowerCase().includes(search.toLowerCase()))
  );

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ block: 'end' });
  }, [activeConvId, threadMessages.length]);

  const q = search.trim().toLowerCase();
  const matchesSearch = (c: Conversation) => !q || convTitle(c).toLowerCase().includes(q);
  const sortByRecent = (a: Conversation, b: Conversation) =>
    (lastMessage(b.id)?.createdAt || b.createdAt || '').localeCompare(lastMessage(a.id)?.createdAt || a.createdAt || '');
  const channels = conversations.filter((c) => c.channelType !== 'direct' && matchesSearch(c));
  const directs = conversations.filter((c) => c.channelType === 'direct' && matchesSearch(c)).sort(sortByRecent);

  const openConversation = (id: string) => {
    setActiveConvId(id);
    setMobileThread(true);
    setError('');
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsId || !activeConvId || (!draft.trim() && !attachment) || sending) return;
    setSending(true);
    setError('');
    try {
      let attachmentFileId: string | undefined;
      if (attachment) {
        const saved = await uploadWorkspaceFile(attachment, { conversationId: activeConvId }, wsId, setUploadPct);
        attachmentFileId = saved.id;
      }
      await apiRequest(
        '/api/chat/messages',
        {
          method: 'POST',
          body: JSON.stringify({ conversationId: activeConvId, body: draft, attachmentFileId }),
        },
        wsId
      );
      setDraft('');
      setAttachment(null);
      setUploadPct(0);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Message not sent. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const startDirect = async () => {
    if (!wsId || picked.length === 0) return;
    setError('');
    try {
      const res = await apiRequest<{ conversation: Conversation }>(
        '/api/chat/direct',
        {
          method: 'POST',
          body: JSON.stringify({ memberIds: picked, title: picked.length > 1 ? groupName : undefined }),
        },
        wsId
      );
      setShowNew(false);
      setPicked([]);
      setGroupName('');
      setPeopleSearch('');
      await load();
      openConversation(res.conversation.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start the chat.');
    }
  };

  const pickablePeople = people.filter(
    (p) =>
      p.id !== me &&
      (!peopleSearch.trim() ||
        p.fullName.toLowerCase().includes(peopleSearch.toLowerCase()) ||
        (p.email || '').toLowerCase().includes(peopleSearch.toLowerCase()))
  );

  const subtitle = (c?: Conversation) => {
    if (!c) return '';
    if (c.channelType === 'direct') {
      const others = (c.memberIds || []).filter((id) => id !== me);
      if (others.length === 1) return `Private chat · ${personById(others[0])?.jobTitle || 'Team member'}`;
      return `Private group · ${(c.memberIds || []).map((id) => (id === me ? 'You' : personById(id)?.fullName.split(' ')[0] || 'Teammate')).join(', ')}`;
    }
    if (c.channelType === 'internal') return 'Team channel · everyone on the team';
    if (c.channelType === 'project') return 'Project channel';
    return 'Client channel · visible to the client';
  };

  const ConversationButton = ({ c }: { c: Conversation }) => {
    const active = activeConvId === c.id;
    const unread = unreadFor(c.id);
    const last = lastMessage(c.id);
    const others = (c.memberIds || []).filter((id) => id !== me);
    return (
      <button
        type="button"
        onClick={() => openConversation(c.id)}
        className={`w-full text-left px-3 py-2.5 rounded-2xl transition-all flex items-center gap-3 ${
          active
            ? 'bg-white dark:bg-[#321320] shadow-xs border border-[#E8E8EE] dark:border-[#522135]'
            : 'border border-transparent hover:bg-white/70 dark:hover:bg-[#2A101B]'
        }`}
      >
        {c.channelType === 'direct' ? (
          others.length === 1 ? (
            <Avatar person={personById(others[0])} />
          ) : (
            <span className="w-8 h-8 rounded-full shrink-0 bg-[#FEF4E8] dark:bg-[#2F1E10] text-[#B86117] dark:text-[#F5B97C] flex items-center justify-center">
              <Users className="w-4 h-4" />
            </span>
          )
        ) : (
          <span
            className={`w-8 h-8 rounded-full shrink-0 flex items-center justify-center ${
              c.channelType === 'client'
                ? 'bg-[#EEF8F2] text-[#1D7A4E] dark:bg-[#132C20] dark:text-[#7CE0AD]'
                : 'bg-[#F4F0FD] text-[#6842B5] dark:bg-[#24183B] dark:text-[#CBB5F7]'
            }`}
          >
            <Hash className="w-4 h-4" />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="flex items-center justify-between gap-2">
            <span className={`text-sm truncate ${unread ? 'font-bold' : 'font-semibold'} text-[#2E0B18] dark:text-[#F8EFF2]`}>
              {convTitle(c)}
            </span>
            {unread > 0 && (
              <span className="px-1.5 min-w-[18px] h-[18px] rounded-full bg-[#A5264F] text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                {unread}
              </span>
            )}
          </span>
          <span className="block text-xs text-[#7E636C] dark:text-[#C2A4AE] truncate">
            {last
              ? `${last.senderId === me ? 'You' : last.senderName.split(' ')[0]}: ${last.body || last.attachmentName || ''}`
              : c.channelType === 'direct'
                ? 'Say hello'
                : c.channelType}
          </span>
        </span>
      </button>
    );
  };

  const sectionLabel = 'px-2 pt-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#8F747D] dark:text-[#A68691]';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#1F0A12] dark:text-[#F8EFF2]">
            Messages
          </h1>
          <p className="text-xs sm:text-sm text-[#70555E] dark:text-[#C2A4AE] mt-0.5 tabular-nums">
            {channels.length} channels{!isClient && ` · ${directs.length} private chats`}
          </p>
        </div>
        {!isClient && (
          <button
            type="button"
            onClick={() => setShowNew(true)}
            className="px-4 py-2 text-sm font-semibold btn-ink rounded-full inline-flex items-center gap-1.5"
          >
            <MessageSquarePlus className="w-4 h-4" />
            New message
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 bento-card overflow-hidden h-[calc(100dvh-19rem)] lg:h-[calc(100dvh-13rem)] min-h-[420px] max-h-[760px]">
        <div
          className={`${mobileThread ? 'hidden' : 'flex'} lg:flex lg:col-span-4 border-r border-[#E8E8EE] dark:border-[#3E1A28] flex-col bg-[#F7F7FA]/60 dark:bg-[#1E0B13] min-h-0`}
        >
          <div className="p-3 border-b border-[#E8E8EE] dark:border-[#3E1A28]">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search chats and messages..."
              aria-label="Search chats"
              className="w-full px-4 py-2 text-sm rounded-full input-surface"
            />
          </div>
          <div className="p-2 flex-1 overflow-y-auto">
            {!isClient && (
              <>
                <div className="flex items-center justify-between">
                  <p className={sectionLabel}>Private chats</p>
                  <button
                    type="button"
                    onClick={() => setShowNew(true)}
                    className="mt-2 mr-1 p-1 rounded-full hover:bg-white dark:hover:bg-[#2A101B] text-[#8F2246] dark:text-[#D6B08A]"
                    aria-label="New private chat"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
                {directs.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => setShowNew(true)}
                    className="w-full text-left px-3 py-2.5 text-xs text-[#70555E] dark:text-[#C2A4AE] hover:text-[#8F2246]"
                  >
                    Message one teammate privately →
                  </button>
                ) : (
                  <div className="space-y-1">
                    {directs.map((c) => (
                      <ConversationButton key={c.id} c={c} />
                    ))}
                  </div>
                )}
              </>
            )}
            <p className={sectionLabel}>Channels</p>
            <div className="space-y-1">
              {channels.map((c) => (
                <ConversationButton key={c.id} c={c} />
              ))}
            </div>
          </div>
        </div>

        <div className={`${mobileThread ? 'flex' : 'hidden'} lg:flex lg:col-span-8 flex-col min-w-0 min-h-0`}>
          <div className="px-4 sm:px-6 py-3.5 border-b border-[#E8E8EE] dark:border-[#3E1A28] flex items-center gap-3 bg-white dark:bg-[#230D16]">
            <button
              type="button"
              onClick={() => setMobileThread(false)}
              className="lg:hidden p-1.5 -ml-1 rounded-full bento-soft"
              aria-label="Back to chats"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            {activeConv?.channelType === 'direct' &&
              (activeConv.memberIds || []).filter((id) => id !== me).length === 1 && (
                <Avatar person={personById((activeConv.memberIds || []).find((id) => id !== me))} size="w-9 h-9" />
              )}
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-base sm:text-lg font-semibold text-[#2E0B18] dark:text-[#F8EFF2] truncate flex items-center gap-1.5">
                {activeConv?.channelType === 'direct' && <Lock className="w-3.5 h-3.5 text-[#8F747D] shrink-0" />}
                {activeConv ? convTitle(activeConv) : 'Select a chat'}
              </h2>
              <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] truncate">{subtitle(activeConv)}</p>
            </div>
          </div>

          <div className="flex-1 min-h-0 p-4 sm:p-5 space-y-4 overflow-y-auto bg-[#F7F7FA]/60 dark:bg-[#17080E]">
            {threadMessages.length === 0 && (
              <p className="text-center text-sm text-[#70555E] dark:text-[#C2A4AE] py-10">
                {search ? 'No messages match your search.' : 'No messages yet. Say hello 👋'}
              </p>
            )}
            {threadMessages.map((m) => {
              const isMe = m.senderId === me;
              return (
                <div key={m.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                  <div className="text-[11px] font-medium text-[#7E636C] dark:text-[#C2A4AE] mb-1">
                    {isMe ? 'You' : m.senderName} · <span className="tabular-nums">{timeLabel(m.createdAt)}</span>
                  </div>
                  <div
                    className={`max-w-[85%] sm:max-w-lg rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      isMe
                        ? 'btn-ink'
                        : 'bg-white dark:bg-[#28101A] border border-[#ECECF1] dark:border-[#3E1A28] text-[#2E0B18] dark:text-[#F8EFF2]'
                    }`}
                  >
                    {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
                    {m.attachmentName &&
                      (m.attachmentFileId ? (
                        <button
                          type="button"
                          onClick={() => setPreviewFile({ id: m.attachmentFileId!, name: m.attachmentName! })}
                          className={`${m.body ? 'mt-2' : ''} inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold ${
                            isMe ? 'bg-white/15 hover:bg-white/25' : 'bg-[#F4F0FD] dark:bg-[#24183B] text-[#6842B5] dark:text-[#CBB5F7]'
                          }`}
                        >
                          <Paperclip className="w-3.5 h-3.5" />
                          <span className="truncate max-w-[220px]">{m.attachmentName}</span>
                        </button>
                      ) : (
                        <p className="mt-1.5 text-xs opacity-80">Attachment: {m.attachmentName}</p>
                      ))}
                  </div>
                </div>
              );
            })}
            <div ref={threadEndRef} />
          </div>

          {error && (
            <p role="alert" className="px-4 pt-2 text-xs font-medium text-[#B42318] bg-white dark:bg-[#230D16]">
              {error}
            </p>
          )}
          {attachment && (
            <div className="px-4 pt-2 bg-white dark:bg-[#230D16] flex items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bento-soft max-w-full">
                <Paperclip className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{attachment.name}</span>
                {sending && <span className="tabular-nums">{uploadPct}%</span>}
                {!sending && (
                  <button type="button" onClick={() => setAttachment(null)} aria-label="Remove attachment">
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </span>
            </div>
          )}
          <form
            onSubmit={handleSend}
            className="p-3 sm:p-4 border-t border-[#E8E8EE] dark:border-[#3E1A28] flex gap-2 bg-white dark:bg-[#230D16]"
          >
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                if (f.size > 25 * 1024 * 1024) {
                  setError('Files can be up to 25 MB.');
                  return;
                }
                setError('');
                setAttachment(f);
              }}
            />
            <button
              type="button"
              disabled={!activeConv || sending}
              onClick={() => fileInputRef.current?.click()}
              className="p-2.5 rounded-full bento-soft shrink-0 disabled:opacity-50"
              aria-label="Attach a file"
              title="Attach a file"
            >
              <Paperclip className="w-4 h-4" />
            </button>
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              disabled={!activeConv}
              placeholder={
                activeConv ? `Message ${activeConv.channelType === 'direct' ? convTitle(activeConv) : `#${activeConv.title}`}` : 'Pick a chat'
              }
              aria-label="Message"
              className="flex-1 min-w-0 px-4 py-2.5 text-sm rounded-full input-surface"
            />
            <button
              type="submit"
              disabled={!activeConv || sending || (!draft.trim() && !attachment)}
              className="px-4 sm:px-5 py-2.5 text-xs sm:text-sm font-semibold btn-ink rounded-full inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span>Send</span>
            </button>
          </form>
        </div>
      </div>

      <SlideOverDrawer
        open={showNew}
        onClose={() => setShowNew(false)}
        title="New message"
        subtitle="Only the people you pick can see this chat"
        icon={MessageSquarePlus}
        tone="lavender"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button type="button" onClick={() => setShowNew(false)} className="px-4 py-2 text-sm font-medium bento-soft rounded-full">
              Cancel
            </button>
            <button
              type="button"
              disabled={picked.length === 0}
              onClick={() => void startDirect()}
              className="px-5 py-2 text-sm font-semibold btn-ink rounded-full disabled:opacity-60"
            >
              {picked.length > 1 ? `Start group chat (${picked.length})` : 'Start chat'}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <input
            value={peopleSearch}
            onChange={(e) => setPeopleSearch(e.target.value)}
            placeholder="Search teammates..."
            aria-label="Search teammates"
            className="w-full px-4 py-2.5 text-sm rounded-xl input-surface"
          />
          {pickablePeople.length === 0 ? (
            <p className="text-sm text-[#70555E] dark:text-[#C2A4AE]">
              {people.length <= 1 ? 'Invite teammates in Settings to message them privately.' : 'No one matches that search.'}
            </p>
          ) : (
            <div className="space-y-1.5">
              {pickablePeople.map((p) => {
                const on = picked.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setPicked(on ? picked.filter((x) => x !== p.id) : [...picked, p.id])}
                    className={`w-full text-left px-3 py-2.5 rounded-2xl flex items-center gap-3 border transition-colors ${
                      on
                        ? 'border-[#8F2246] bg-[#FDF0F3] dark:bg-[#321320]'
                        : 'border-[#E8E8EE] dark:border-[#3E1A28] hover:bg-[#F7F7FA] dark:hover:bg-[#2A101B]'
                    }`}
                  >
                    <Avatar person={p} size="w-9 h-9" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2] truncate">{p.fullName}</span>
                      <span className="block text-xs text-[#7E636C] dark:text-[#C2A4AE] truncate">{p.jobTitle || p.email}</span>
                    </span>
                    <span
                      className={`w-5 h-5 rounded-full border flex items-center justify-center ${
                        on ? 'bg-[#8F2246] border-[#8F2246] text-white' : 'border-[#D8D8E0]'
                      }`}
                    >
                      {on && <Check className="w-3 h-3" />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          {picked.length > 1 && (
            <div>
              <label htmlFor="group-name" className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
                Group name (optional)
              </label>
              <input
                id="group-name"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="e.g. Launch squad"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
              />
            </div>
          )}
        </div>
      </SlideOverDrawer>

      <FilePreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />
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
  const isClientUser = session?.activeMembership.roleKey === 'client';
  const { status: google } = useGoogleIntegration();
  const googleConnected = google?.connection?.status === 'connected';
  const [showNew, setShowNew] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [team, setTeam] = useState<Profile[]>([]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const blankForm = () => ({
    title: '',
    eventType: 'meeting' as CalendarEvent['eventType'],
    ...defaultEventTimes(),
    clientId: '',
    locationOrLink: '',
    notes: '',
    attendeeIds: [] as string[],
    addMeet: true,
  });
  const [form, setForm] = useState(blankForm);

  const load = async () => {
    if (!wsId) return;
    const [eRes, cRes] = await Promise.all([
      apiRequest<{ events: CalendarEvent[] }>('/api/calendar', {}, wsId),
      isClientUser
        ? Promise.resolve({ clients: [] as Client[], team: [] as Profile[] })
        : apiRequest<{ clients: Client[]; team?: Profile[] }>('/api/clients', {}, wsId),
    ]);
    setEvents(eRes.events);
    setClients(cRes.clients);
    setTeam(cRes.team || []);
  };

  useEffect(() => {
    void load();
  }, [wsId]);

  const syncNotice = (ev?: CalendarEvent) => {
    if (!ev) return;
    if (ev.syncStatus === 'synced') {
      setNotice({ tone: 'ok', text: ev.meetUrl ? 'Saved and added to Google Calendar with a Meet link.' : 'Saved and synced to Google Calendar.' });
    } else if (ev.syncStatus === 'failed' || ev.syncStatus === 'needs_reauth') {
      setNotice({ tone: 'err', text: `Saved in Structura, but ${ev.syncError || 'Google Calendar could not be updated.'}` });
    } else {
      setNotice({ tone: 'ok', text: 'Event saved.' });
    }
  };

  const openNew = (date?: string) => {
    setEditingId(null);
    setForm({ ...blankForm(), ...(date ? { startAt: `${date}T10:00`, endAt: `${date}T10:45` } : {}) });
    setShowNew(true);
  };

  const openEdit = (ev: CalendarEvent) => {
    setEditingId(ev.id);
    setForm({
      title: ev.title,
      eventType: ev.eventType,
      startAt: ev.startAt,
      endAt: ev.endAt || ev.startAt,
      clientId: ev.clientId || '',
      locationOrLink: ev.meetUrl && ev.locationOrLink === ev.meetUrl ? '' : ev.locationOrLink,
      notes: ev.notes,
      attendeeIds: ev.attendeeIds || [],
      addMeet: ev.addMeet ?? (ev.eventType === 'meeting' || ev.eventType === 'client_booking'),
    });
    setShowNew(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsId) return;
    if (form.endAt && form.endAt < form.startAt) {
      setNotice({ tone: 'err', text: 'The event must end after it starts.' });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const payload = {
        ...form,
        locationOrLink: form.locationOrLink || (editingId ? events.find((x) => x.id === editingId)?.meetUrl || '' : ''),
      };
      const res = await apiRequest<{ event: CalendarEvent }>(
        editingId ? `/api/calendar/${editingId}` : '/api/calendar',
        { method: editingId ? 'PATCH' : 'POST', body: JSON.stringify(payload) },
        wsId
      );
      setShowNew(false);
      setEditingId(null);
      setForm(blankForm());
      syncNotice(res.event);
      await load();
    } catch (err) {
      setNotice({ tone: 'err', text: err instanceof Error ? err.message : 'Could not save the event.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!wsId) return;
    const ev = events.find((x) => x.id === id);
    if (!window.confirm(`Cancel "${ev?.title || 'this event'}"?${ev?.googleEventId ? ' It will also be removed from Google Calendar and attendees will be notified.' : ''}`)) return;
    try {
      const res = await apiRequest<{ warning?: string }>(`/api/calendar/${id}`, { method: 'DELETE' }, wsId);
      setNotice(res.warning ? { tone: 'err', text: res.warning } : { tone: 'ok', text: 'Event cancelled.' });
    } catch (err) {
      setNotice({ tone: 'err', text: err instanceof Error ? err.message : 'Could not cancel the event.' });
    }
    await load();
  };

  const retrySync = async (id: string) => {
    if (!wsId) return;
    setSyncingId(id);
    try {
      const res = await apiRequest<{ event: CalendarEvent }>(`/api/calendar/${id}/sync`, { method: 'POST' }, wsId);
      syncNotice(res.event);
      await load();
    } catch (err) {
      setNotice({ tone: 'err', text: err instanceof Error ? err.message : 'Sync failed.' });
    } finally {
      setSyncingId(null);
    }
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
  const openNewOn = (date: string) => openNew(date);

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
            onClick={() => openNew()}
            className="px-4 py-2 text-xs sm:text-sm font-semibold btn-ink rounded-full inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>New Event</span>
          </button>
        </div>
      </div>

      {google?.connection?.status === 'needs_reauth' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl section-rose">
          <p className="text-sm text-[#9F1F44]">
            <strong>Google Calendar access expired.</strong> New and changed events can&apos;t sync until it&apos;s reconnected.
          </p>
          {google.canManage && wsId && (
            <button type="button" onClick={() => void startGoogleConnect(wsId)} className="px-4 py-2 text-xs font-semibold btn-ink rounded-full shrink-0">
              Reconnect Google
            </button>
          )}
        </div>
      )}
      {google?.configured && !google.connection && google.canManage && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-white border border-[#ECECF1] dark:bg-[#1C0A11] dark:border-[#3E1A28]">
          <p className="text-sm text-[#583340] dark:text-[#DEC8CF]">
            Connect Google Calendar to add Google Meet links and send invites automatically.
          </p>
          {wsId && (
            <button type="button" onClick={() => void startGoogleConnect(wsId)} className="px-4 py-2 text-xs font-semibold btn-ink rounded-full shrink-0">
              Connect Google Account
            </button>
          )}
        </div>
      )}
      {notice && (
        <div className={`flex items-start justify-between gap-3 p-3 rounded-xl text-sm ${notice.tone === 'ok' ? 'section-sage text-[#1D7A4E]' : 'section-rose text-[#9F1F44]'}`}>
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss" className="text-xs font-semibold opacity-70 hover:opacity-100">
            ✕
          </button>
        </div>
      )}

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
                <span className="text-xs text-[#7E636C] dark:text-[#C2A4AE]">{LOCAL_TZ_LABEL}</span>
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
                                  onClick={() => openEdit(ev)}
                                  className="p-1.5 rounded-xl text-[#7E636C] hover:text-[#2E0B18] hover:bg-white/70 dark:hover:bg-black/20 transition-colors"
                                  aria-label="Edit or reschedule event"
                                  title="Edit or reschedule"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                              )}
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
                                onClick={() => openNew()}
                                className="w-7 h-7 rounded-full btn-ink text-xs font-semibold flex items-center justify-center ring-2 ring-white dark:ring-[#230D16]"
                                title="Schedule follow-up"
                              >
                                +
                              </button>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {ev.syncStatus === 'synced' && (
                                <a
                                  href={ev.googleHtmlLink || 'https://calendar.google.com'}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/90 dark:bg-[#1B0A11]/80 text-[11px] font-medium text-[#1D7A4E]"
                                  title="Open in Google Calendar"
                                >
                                  <CalendarIcon className="w-3 h-3" /> In Google Calendar
                                </a>
                              )}
                              {(ev.syncStatus === 'failed' || ev.syncStatus === 'needs_reauth') && !isClientUser && (
                                <button
                                  type="button"
                                  onClick={() => void retrySync(ev.id)}
                                  disabled={syncingId === ev.id}
                                  title={ev.syncError}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/90 dark:bg-[#1B0A11]/80 text-[11px] font-semibold text-[#A5264F] disabled:opacity-60"
                                >
                                  <RefreshCw className={`w-3 h-3 ${syncingId === ev.id ? 'animate-spin' : ''}`} /> Retry Google sync
                                </button>
                              )}
                              {(() => {
                                const joinUrl = ev.meetUrl || (/^https?:\/\//.test(ev.locationOrLink) ? ev.locationOrLink : '');
                                if (joinUrl) {
                                  return (
                                    <a
                                      href={joinUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full btn-ink text-xs font-semibold"
                                    >
                                      <Video className="w-3.5 h-3.5" /> Join meeting
                                    </a>
                                  );
                                }
                                return ev.locationOrLink ? (
                                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/90 dark:bg-[#1B0A11]/80 text-[11px] font-medium text-[#583340] dark:text-[#DEC8CF] max-w-full truncate">
                                    <ExternalLink className="w-3 h-3 shrink-0 text-[#8F2246] dark:text-[#D6B08A]" />
                                    <span className="truncate max-w-[200px]">{ev.locationOrLink}</span>
                                  </span>
                                ) : null;
                              })()}
                            </div>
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
              {nextEvent.meetUrl || /^https?:\/\//.test(nextEvent.locationOrLink) ? (
                <a
                  href={nextEvent.meetUrl || nextEvent.locationOrLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full btn-ink text-sm font-semibold"
                >
                  <Video className="w-4 h-4" /> Join meeting
                </a>
              ) : nextEvent.locationOrLink ? (
                <div className="rounded-xl bg-white/80 dark:bg-[#1B3A2A] px-3 py-2 text-xs text-[#1D7A4E] dark:text-[#7CE0AD] truncate">
                  {nextEvent.locationOrLink}
                </div>
              ) : null}
            </div>
          )}
        </aside>
      </div>

      <SlideOverDrawer
        open={showNew}
        onClose={() => {
          setShowNew(false);
          setEditingId(null);
        }}
        title={editingId ? 'Edit Event' : 'Schedule Event'}
        subtitle={editingId ? 'Reschedule or update details' : 'Add a client call or milestone'}
        icon={Video}
        tone="lavender"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => {
                setShowNew(false);
                setEditingId(null);
              }}
              className="px-4 py-2 text-sm font-medium bento-soft rounded-full"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="new-event-form"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold btn-ink rounded-full inline-flex items-center gap-2 disabled:opacity-60"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {editingId ? 'Save Changes' : 'Save Event'}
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

          {!isClientUser && (
            <div>
              <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
                Type
              </label>
              <OptionPills
                value={form.eventType}
                onChange={(eventType) =>
                  setForm({ ...form, eventType, addMeet: eventType === 'meeting' || eventType === 'client_booking' })
                }
                columns={2}
                items={[
                  { value: 'meeting', label: 'Team Meeting', tone: 'sky' },
                  { value: 'client_booking', label: 'Client Booking', tone: 'sage' },
                  { value: 'project_milestone', label: 'Milestone', tone: 'lavender' },
                  { value: 'task_deadline', label: 'Deadline', tone: 'rose' },
                ]}
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
                Starts
              </label>
              <input
                type="datetime-local"
                required
                value={form.startAt}
                onChange={(e) => {
                  const startAt = e.target.value;
                  setForm((f) => ({ ...f, startAt, endAt: !f.endAt || f.endAt <= startAt ? startAt : f.endAt }));
                }}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
                Ends
              </label>
              <input
                type="datetime-local"
                value={form.endAt}
                min={form.startAt}
                onChange={(e) => setForm({ ...form, endAt: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface font-mono"
              />
            </div>
          </div>

          {!isClientUser && (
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
              {googleConnected && form.clientId && (
                <p className="text-[11px] text-[#7E636C] mt-1">The client&apos;s contact email gets the Google invite.</p>
              )}
            </div>
          )}

          {!isClientUser && team.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
                Team attendees
              </label>
              <div className="flex flex-wrap gap-1.5">
                {team.map((m) => {
                  const on = form.attendeeIds.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          attendeeIds: on ? f.attendeeIds.filter((x) => x !== m.id) : [...f.attendeeIds, m.id],
                        }))
                      }
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                        on
                          ? 'bg-[#2E0B18] text-white border-[#2E0B18]'
                          : 'border-[#E4E4EA] text-[#583340] hover:bg-[#F7F7FA] dark:border-[#4B2031] dark:text-[#DEC8CF]'
                      }`}
                    >
                      {m.fullName}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {googleConnected && (form.eventType === 'meeting' || form.eventType === 'client_booking') && (
            <label className="flex items-start gap-3 p-3 rounded-xl bg-[#F7F7FA] dark:bg-[#241019] cursor-pointer">
              <input
                type="checkbox"
                checked={form.addMeet}
                onChange={(e) => setForm({ ...form, addMeet: e.target.checked })}
                className="mt-0.5 w-4 h-4 accent-[#2E0B18]"
              />
              <span className="text-xs text-[#583340] dark:text-[#DEC8CF]">
                <span className="block font-semibold text-sm text-[#2E0B18] dark:text-[#F8EFF2]">Add a Google Meet link</span>
                Created in {google?.connection?.email}&apos;s Google Calendar and shared with attendees.
              </span>
            </label>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
              {googleConnected && form.addMeet ? 'Location (optional)' : 'Meeting link or location'}
            </label>
            <input
              value={form.locationOrLink}
              onChange={(e) => setForm({ ...form, locationOrLink: e.target.value })}
              placeholder={googleConnected && form.addMeet ? 'Google Meet link is added automatically' : 'e.g. https://zoom.us/j/… or Victoria Island office'}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
              Notes / agenda
            </label>
            <textarea
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              rows={3}
              maxLength={4000}
              placeholder="Shared with attendees in the calendar invite"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface resize-y"
            />
          </div>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
