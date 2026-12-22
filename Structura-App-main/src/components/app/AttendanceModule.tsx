import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Clock, Download, LogIn, LogOut, Pencil, Trash2, Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import type { AttendanceRecord, AttendanceSummary } from '../../types/database';
import { Modal, SegmentedTabs } from '../ui/StructuraMark';

type Range = 'today' | 'week' | 'month';

function startOfDay(d = new Date()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function startOfWeek(d = new Date()) {
  const x = startOfDay(d);
  const day = (x.getDay() + 6) % 7; // Monday = 0
  x.setDate(x.getDate() - day);
  return x;
}

function startOfMonth(d = new Date()) {
  const x = startOfDay(d);
  x.setDate(1);
  return x;
}

function rangeStart(range: Range) {
  return range === 'today' ? startOfDay() : range === 'week' ? startOfWeek() : startOfMonth();
}

export function formatMinutes(total: number) {
  const m = Math.max(0, Math.round(total));
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h ? `${h}h ${String(r).padStart(2, '0')}m` : `${r}m`;
}

function formatTime(iso?: string) {
  return iso ? new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '—';
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
}

function toLocalInput(iso?: string) {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function durationMinutes(rec: AttendanceRecord, now: number) {
  const end = rec.clockOutAt ? Date.parse(rec.clockOutAt) : now;
  return Math.max(0, (end - Date.parse(rec.clockInAt)) / 60000);
}

function elapsed(fromIso: string, now: number) {
  const s = Math.max(0, Math.floor((now - Date.parse(fromIso)) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

function csvCell(value: string) {
  return `"${value.replace(/"/g, '""')}"`;
}

export function AttendanceModule() {
  const { session } = useAuth();
  const wsId = session?.activeWorkspace.id;
  const [range, setRange] = useState<Range>('week');
  const [data, setData] = useState<AttendanceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [staffFilter, setStaffFilter] = useState('all');
  const [now, setNow] = useState(Date.now());
  const [loadedAt, setLoadedAt] = useState(Date.now());
  const [editing, setEditing] = useState<AttendanceRecord | null>(null);
  const [editForm, setEditForm] = useState({ clockInAt: '', clockOutAt: '', editNote: '' });
  const [editError, setEditError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!wsId) return;
    const params = new URLSearchParams({
      from: rangeStart(range).toISOString(),
      to: new Date(Date.now() + 60_000).toISOString(),
      todayStart: startOfDay().toISOString(),
      weekStart: startOfWeek().toISOString(),
    });
    try {
      const res = await apiRequest<AttendanceSummary>(`/api/attendance?${params}`, {}, wsId);
      setData(res);
      setLoadedAt(Date.now());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load attendance.');
    } finally {
      setLoading(false);
    }
  }, [wsId, range]);

  useEffect(() => {
    void load();
  }, [load]);

  // Live clock for running timers; refresh data every minute so team status stays current.
  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    const refresh = window.setInterval(() => void load(), 60_000);
    return () => {
      window.clearInterval(tick);
      window.clearInterval(refresh);
    };
  }, [load]);

  const nameFor = useMemo(() => {
    const map = new Map<string, string>();
    data?.staff.forEach((s) => map.set(s.userId, s.fullName));
    if (session) map.set(session.user.id, session.user.fullName);
    return (id: string) => map.get(id) || 'Former team member';
  }, [data, session]);

  const visibleRecords = useMemo(
    () =>
      (data?.records || []).filter((r) => staffFilter === 'all' || r.userId === staffFilter),
    [data, staffFilter]
  );

  const handleClock = async (action: 'clock-in' | 'clock-out') => {
    if (!wsId) return;
    setBusy(true);
    setError(null);
    try {
      await apiRequest(
        `/api/attendance/${action}`,
        { method: 'POST', body: JSON.stringify({ note }) },
        wsId
      );
      setNote('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
      await load();
    } finally {
      setBusy(false);
    }
  };

  const openEdit = (rec: AttendanceRecord) => {
    setEditing(rec);
    setEditError(null);
    setEditForm({
      clockInAt: toLocalInput(rec.clockInAt),
      clockOutAt: toLocalInput(rec.clockOutAt),
      editNote: '',
    });
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsId || !editing) return;
    setEditError(null);
    try {
      await apiRequest(
        `/api/attendance/${editing.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            clockInAt: new Date(editForm.clockInAt).toISOString(),
            clockOutAt: editForm.clockOutAt ? new Date(editForm.clockOutAt).toISOString() : null,
            editNote: editForm.editNote,
          }),
        },
        wsId
      );
      setEditing(null);
      await load();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Could not save changes.');
    }
  };

  const deleteRecord = async (rec: AttendanceRecord) => {
    if (!wsId) return;
    if (!window.confirm(`Delete ${nameFor(rec.userId)}'s entry from ${formatDate(rec.clockInAt)}?`)) return;
    try {
      await apiRequest(`/api/attendance/${rec.id}`, { method: 'DELETE' }, wsId);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete entry.');
    }
  };

  const exportCsv = () => {
    const rows = [
      ['Staff', 'Date', 'Clock in', 'Clock out', 'Hours', 'Clock-in note', 'Clock-out note', 'Edited by manager'],
      ...visibleRecords.map((r) => [
        nameFor(r.userId),
        new Date(r.clockInAt).toLocaleDateString(),
        new Date(r.clockInAt).toLocaleString(),
        r.clockOutAt ? new Date(r.clockOutAt).toLocaleString() : 'Still clocked in',
        (durationMinutes(r, now) / 60).toFixed(2),
        r.clockInNote || '',
        r.clockOutNote || '',
        r.editedAt ? `Yes${r.editNote ? ` (${r.editNote})` : ''}` : 'No',
      ]),
    ];
    const csv = rows.map((row) => row.map((c) => csvCell(String(c))).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance-${range}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading && !data) {
    return <div className="bento-card p-8 text-sm text-[#70555E] dark:text-[#C2A4AE]">Loading attendance…</div>;
  }

  const me = data?.me;
  const open = me?.openRecord || null;
  const seats = data?.seats;
  const canManage = Boolean(data?.canManage);
  const liveExtra = open ? Math.max(0, (now - loadedAt) / 60000) : 0;
  const clockedInCount = data?.staff.filter((s) => s.openRecord).length || 0;
  const rangeLabel = range === 'today' ? 'Today' : range === 'week' ? 'This week' : 'This month';
  const myRangeMinutes = (data?.records || [])
    .filter((r) => r.userId === session?.user.id)
    .reduce((sum, r) => {
      const from = rangeStart(range).getTime();
      const start = Math.max(Date.parse(r.clockInAt), from);
      const end = r.clockOutAt ? Date.parse(r.clockOutAt) : now;
      return sum + Math.max(0, (end - start) / 60000);
    }, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#1F0A12] dark:text-[#F8EFF2]">
            Time Attendance
          </h1>
          <p className="text-sm text-[#70555E] dark:text-[#C2A4AE] mt-0.5">
            {new Date(now).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            {seats && (
              <span className="tabular-nums">
                {' '}
                · {seats.used}
                {seats.limit !== null ? ` of ${seats.limit}` : ''} staff seats used
                {seats.planName ? ` on ${seats.planName}` : ''}
              </span>
            )}
          </p>
        </div>
        <SegmentedTabs
          value={range}
          onChange={setRange}
          items={[
            { value: 'today', label: 'Today', tone: 'rose' },
            { value: 'week', label: 'This week', tone: 'lavender' },
            { value: 'month', label: 'This month', tone: 'sage' },
          ]}
        />
      </div>

      {error && (
        <div className="rounded-2xl px-4 py-3 text-sm bg-[#FDF0F3] text-[#9F1F44] dark:bg-[#3A1624] dark:text-[#F4B8CA]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-5">
        {/* Clock card */}
        <div className={`p-6 sm:p-7 rounded-3xl ${open ? 'bento-burgundy text-white' : 'bento-card'}`}>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider opacity-80">
            <Clock className="w-4 h-4" />
            {open ? 'You are clocked in' : 'You are clocked out'}
          </div>
          {me && !me.eligible ? (
            <p className="mt-4 text-sm text-[#70555E] dark:text-[#C2A4AE]">{me.reason}</p>
          ) : (
            <>
              <div className="mt-3 text-5xl sm:text-6xl font-semibold tabular-nums tracking-tight">
                {open ? elapsed(open.clockInAt, now) : '00:00:00'}
              </div>
              <p className={`mt-2 text-sm ${open ? 'text-white/80' : 'text-[#70555E] dark:text-[#C2A4AE]'}`}>
                {open
                  ? `Since ${formatTime(open.clockInAt)}${open.clockInNote ? ` · “${open.clockInNote}”` : ''}`
                  : 'Clock in when you start work. Your hours are added up automatically.'}
              </p>
              <div className="mt-5 flex flex-col sm:flex-row gap-2.5">
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={280}
                  placeholder={open ? 'Add a note for clock-out (optional)' : 'Add a note, e.g. "Working from site" (optional)'}
                  className="flex-1 px-4 py-2.5 text-sm rounded-full input-surface text-[#2E0B18] dark:text-[#F8EFF2]"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleClock(open ? 'clock-out' : 'clock-in')}
                  className={`px-6 py-2.5 text-sm font-semibold rounded-full inline-flex items-center justify-center gap-2 disabled:opacity-60 ${
                    open ? 'bg-white text-[#8F2246] hover:bg-white/90' : 'btn-burgundy'
                  }`}
                >
                  {open ? <LogOut className="w-4 h-4" /> : <LogIn className="w-4 h-4" />}
                  {busy ? 'Saving…' : open ? 'Clock out' : 'Clock in'}
                </button>
              </div>
            </>
          )}
        </div>

        {/* Totals */}
        <div className="grid grid-cols-2 gap-4">
          <div className="bento-card p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#70555E] dark:text-[#C2A4AE]">Today</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-[#2E0B18] dark:text-[#F8EFF2]">
              {formatMinutes((me?.todayMinutes || 0) + liveExtra)}
            </p>
            <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] mt-1">Your hours</p>
          </div>
          <div className="bento-card p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#70555E] dark:text-[#C2A4AE]">This week</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-[#2E0B18] dark:text-[#F8EFF2]">
              {formatMinutes((me?.weekMinutes || 0) + liveExtra)}
            </p>
            <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] mt-1">Your hours, from Monday</p>
          </div>
          <div className="bento-card p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#70555E] dark:text-[#C2A4AE]">{rangeLabel}</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-[#2E0B18] dark:text-[#F8EFF2]">
              {formatMinutes(myRangeMinutes)}
            </p>
            <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] mt-1">Your hours in range</p>
          </div>
          <div className="bento-card p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#70555E] dark:text-[#C2A4AE]">
              {canManage ? 'In right now' : 'Sessions'}
            </p>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-[#2E0B18] dark:text-[#F8EFF2]">
              {canManage
                ? `${clockedInCount} / ${data?.staff.length || 0}`
                : (data?.records || []).filter((r) => r.userId === session?.user.id).length}
            </p>
            <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] mt-1">
              {canManage ? 'Staff clocked in' : `${rangeLabel.toLowerCase()}`}
            </p>
          </div>
        </div>
      </div>

      {/* Team status (managers) */}
      {canManage && (
        <div className="bento-card p-5 sm:p-6">
          <div className="flex items-center gap-2 mb-4">
            <Users className="w-4 h-4 text-[#8F2246] dark:text-[#D6B08A]" />
            <h2 className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">Team status</h2>
          </div>
          {data && data.staff.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {data.staff.map((s) => (
                <button
                  key={s.userId}
                  type="button"
                  onClick={() => setStaffFilter(staffFilter === s.userId ? 'all' : s.userId)}
                  className={`text-left p-4 rounded-2xl border transition-colors ${
                    staffFilter === s.userId
                      ? 'border-[#8F2246] dark:border-[#D6B08A]'
                      : 'border-transparent bento-soft'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-[#2E0B18] dark:text-[#F8EFF2] truncate">{s.fullName}</span>
                    {!s.canClock ? (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#F2F2F5] text-[#7E636C] dark:bg-[#321420] dark:text-[#C2A4AE]">
                        No seat
                      </span>
                    ) : s.openRecord ? (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#E6F4EA] text-[#1E6B3A] dark:bg-[#173524] dark:text-[#9BD9B0]">
                        In · {formatTime(s.openRecord.clockInAt)}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#FDF0F3] text-[#9F1F44] dark:bg-[#3A1624] dark:text-[#F4B8CA]">
                        Out
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] mt-1 truncate">{s.jobTitle || s.email}</p>
                  <p className="text-xs mt-2 tabular-nums text-[#2E0B18] dark:text-[#F8EFF2]">
                    {formatMinutes(s.minutesInRange)} <span className="text-[#70555E] dark:text-[#C2A4AE]">{rangeLabel.toLowerCase()}</span>
                  </p>
                </button>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[#70555E] dark:text-[#C2A4AE]">No active staff yet. Add team members in Settings.</p>
          )}
        </div>
      )}

      {/* History */}
      <div className="bento-card overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5 sm:p-6 pb-4">
          <h2 className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
            {canManage ? 'Attendance log' : 'My attendance'} · {rangeLabel}
          </h2>
          <div className="flex items-center gap-2">
            {canManage && (
              <select
                value={staffFilter}
                onChange={(e) => setStaffFilter(e.target.value)}
                className="px-3 py-2 text-xs rounded-full input-surface"
              >
                <option value="all">All staff</option>
                {data?.staff.map((s) => (
                  <option key={s.userId} value={s.userId}>
                    {s.fullName}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={exportCsv}
              disabled={visibleRecords.length === 0}
              className="px-4 py-2 text-xs font-semibold bento-soft rounded-full inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
          </div>
        </div>
        {visibleRecords.length === 0 ? (
          <p className="px-6 pb-6 text-sm text-[#70555E] dark:text-[#C2A4AE]">No attendance entries for this period.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="table-head-surface text-xs uppercase tracking-wider text-[#70555E] dark:text-[#C2A4AE]">
                <tr>
                  {canManage && <th className="text-left font-semibold px-5 py-3">Staff</th>}
                  <th className="text-left font-semibold px-5 py-3">Date</th>
                  <th className="text-left font-semibold px-5 py-3">In</th>
                  <th className="text-left font-semibold px-5 py-3">Out</th>
                  <th className="text-left font-semibold px-5 py-3">Hours</th>
                  <th className="text-left font-semibold px-5 py-3">Notes</th>
                  {canManage && <th className="px-5 py-3" />}
                </tr>
              </thead>
              <tbody>
                {visibleRecords.map((r) => (
                  <tr key={r.id} className="border-t border-[#F1E6E9] dark:border-[#3A1A26]">
                    {canManage && (
                      <td className="px-5 py-3 font-medium text-[#2E0B18] dark:text-[#F8EFF2] whitespace-nowrap">
                        {nameFor(r.userId)}
                      </td>
                    )}
                    <td className="px-5 py-3 whitespace-nowrap">{formatDate(r.clockInAt)}</td>
                    <td className="px-5 py-3 tabular-nums whitespace-nowrap">{formatTime(r.clockInAt)}</td>
                    <td className="px-5 py-3 tabular-nums whitespace-nowrap">
                      {r.clockOutAt ? (
                        formatTime(r.clockOutAt)
                      ) : (
                        <span className="text-[#1E6B3A] dark:text-[#9BD9B0] font-semibold">Working</span>
                      )}
                    </td>
                    <td className="px-5 py-3 tabular-nums whitespace-nowrap">{formatMinutes(durationMinutes(r, now))}</td>
                    <td className="px-5 py-3 text-xs text-[#70555E] dark:text-[#C2A4AE] max-w-[260px]">
                      {[r.clockInNote, r.clockOutNote].filter(Boolean).join(' · ')}
                      {r.editedAt && (
                        <span className="block italic">Edited by manager{r.editNote ? `: ${r.editNote}` : ''}</span>
                      )}
                    </td>
                    {canManage && (
                      <td className="px-5 py-3 whitespace-nowrap text-right">
                        <button
                          type="button"
                          onClick={() => openEdit(r)}
                          className="p-1.5 rounded-full hover:bg-[#F7F7FA] dark:hover:bg-[#321420]"
                          aria-label="Edit entry"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteRecord(r)}
                          className="p-1.5 rounded-full hover:bg-[#FDF0F3] dark:hover:bg-[#3A1624] text-[#9F1F44]"
                          aria-label="Delete entry"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title="Correct attendance entry">
        {editing && (
          <form onSubmit={saveEdit} className="space-y-4">
            <p className="text-sm text-[#70555E] dark:text-[#C2A4AE]">
              {nameFor(editing.userId)} · changes are recorded in the audit log.
            </p>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Clock in</label>
              <input
                type="datetime-local"
                required
                value={editForm.clockInAt}
                onChange={(e) => setEditForm({ ...editForm, clockInAt: e.target.value })}
                className="w-full px-4 py-2 text-sm rounded-full input-surface"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Clock out (leave empty if still working)</label>
              <input
                type="datetime-local"
                value={editForm.clockOutAt}
                onChange={(e) => setEditForm({ ...editForm, clockOutAt: e.target.value })}
                className="w-full px-4 py-2 text-sm rounded-full input-surface"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Reason for change</label>
              <input
                value={editForm.editNote}
                onChange={(e) => setEditForm({ ...editForm, editNote: e.target.value })}
                maxLength={280}
                placeholder="e.g. Forgot to clock out"
                className="w-full px-4 py-2 text-sm rounded-full input-surface"
              />
            </div>
            {editError && <p className="text-sm text-[#9F1F44] dark:text-[#F4B8CA]">{editError}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 text-sm font-semibold bento-soft rounded-full"
              >
                Cancel
              </button>
              <button type="submit" className="px-5 py-2 text-sm font-semibold btn-burgundy rounded-full">
                Save changes
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
