import React from 'react';
import { Check, UserRound } from 'lucide-react';
import type { Profile } from '../../types/database';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parts(iso?: string) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return { y, m, d };
}

export function offsetIsoDate(days: number, from?: string): string {
  const base = from && parts(from) ? new Date(`${from.slice(0, 10)}T12:00:00`) : new Date();
  base.setDate(base.getDate() + days);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, '0');
  const d = String(base.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** "25 Dec 2026", or a range: "25 – 30 Dec 2026", "28 Dec – 3 Jan 2027". */
export function formatDateRange(start: string | undefined, end: string): string {
  const e = parts(end);
  if (!e) return end || '—';
  const endLabel = `${e.d} ${MONTHS[e.m - 1]} ${e.y}`;
  const s = parts(start);
  if (!s || start!.slice(0, 10) === end.slice(0, 10)) return endLabel;
  if (s.y === e.y && s.m === e.m) return `${s.d} – ${endLabel}`;
  if (s.y === e.y) return `${s.d} ${MONTHS[s.m - 1]} – ${endLabel}`;
  return `${s.d} ${MONTHS[s.m - 1]} ${s.y} – ${endLabel}`;
}

const labelCls = 'text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2]';
const inputCls = 'w-full px-3.5 py-2.5 text-sm rounded-xl input-surface font-mono';

/**
 * A due date that can optionally span several days.
 * `start` empty means a single-day deadline.
 */
export function DateRangeField({
  label,
  start,
  end,
  onChange,
  presets = [3, 7, 14],
  disabled,
  idPrefix,
}: {
  label: string;
  start: string;
  end: string;
  onChange: (next: { start: string; end: string }) => void;
  presets?: number[];
  disabled?: boolean;
  idPrefix: string;
}) {
  const isRange = Boolean(start);
  const toggleRange = (on: boolean) => {
    if (on) {
      const today = offsetIsoDate(0);
      const s = end && end > today ? today : offsetIsoDate(-1, end || today);
      onChange({ start: s, end: end || offsetIsoDate(7) });
    } else {
      onChange({ start: '', end });
    }
  };
  return (
    <div>
      <div className="flex items-center justify-between mb-1 gap-2 flex-wrap">
        <span className={labelCls}>{label}</span>
        {!disabled && (
          <div className="flex items-center gap-1">
            {presets.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => onChange({ start, end: offsetIsoDate(d) })}
                className="px-2 py-0.5 text-[11px] font-semibold rounded-full bg-[#F8EBEE] text-[#8F2246] dark:bg-[#351422] dark:text-[#D6B08A]"
              >
                +{d}d
              </button>
            ))}
          </div>
        )}
      </div>
      {isRange ? (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor={`${idPrefix}-start`} className="block text-[11px] text-[#70555E] dark:text-[#C2A4AE] mb-0.5">
              From
            </label>
            <input
              id={`${idPrefix}-start`}
              type="date"
              disabled={disabled}
              value={start}
              max={end || undefined}
              onChange={(e) => onChange({ start: e.target.value, end })}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor={`${idPrefix}-end`} className="block text-[11px] text-[#70555E] dark:text-[#C2A4AE] mb-0.5">
              To
            </label>
            <input
              id={`${idPrefix}-end`}
              type="date"
              disabled={disabled}
              value={end}
              min={start || undefined}
              onChange={(e) => onChange({ start, end: e.target.value })}
              className={inputCls}
            />
          </div>
        </div>
      ) : (
        <input
          type="date"
          aria-label={label}
          disabled={disabled}
          value={end}
          onChange={(e) => onChange({ start: '', end: e.target.value })}
          className={inputCls}
        />
      )}
      {!disabled && (
        <label className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] text-[#70555E] dark:text-[#C2A4AE] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={isRange}
            onChange={(e) => toggleRange(e.target.checked)}
            className="accent-[#8F2246]"
          />
          Spans several days
          {isRange && end && <span className="font-semibold">· {formatDateRange(start, end)}</span>}
        </label>
      )}
    </div>
  );
}

/** Single team member dropdown. */
export function AssigneeSelect({
  team,
  value,
  onChange,
  disabled,
  id,
  label = 'Assign to',
}: {
  team: Profile[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  id: string;
  label?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className={`block mb-1 ${labelCls}`}>
        {label}
      </label>
      <div className="relative">
        <UserRound className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#8F2246] dark:text-[#D6B08A] pointer-events-none" />
        <select
          id={id}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-xl input-surface"
        >
          {team.map((m) => (
            <option key={m.id} value={m.id}>
              {m.fullName}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

/** Toggle chips to pick several team members. */
export function MemberChips({
  team,
  value,
  onChange,
  disabled,
  label = 'Team members',
  hint,
}: {
  team: Profile[];
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
  label?: string;
  hint?: string;
}) {
  const toggle = (id: string) =>
    onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <div>
      <p className={`mb-1.5 ${labelCls}`}>{label}</p>
      {team.length === 0 ? (
        <p className="text-xs text-[#70555E] dark:text-[#C2A4AE]">No team members yet.</p>
      ) : (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
          {team.map((m) => {
            const on = value.includes(m.id);
            return (
              <button
                key={m.id}
                type="button"
                disabled={disabled}
                aria-pressed={on}
                onClick={() => toggle(m.id)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors disabled:opacity-60 ${
                  on
                    ? 'bg-[#8F2246] border-[#8F2246] text-white'
                    : 'bg-white dark:bg-[#24101A] border-[#E8DCE0] dark:border-[#3E1A28] text-[#4B2735] dark:text-[#E5D2D9]'
                }`}
              >
                {on && <Check className="w-3 h-3" />}
                {m.fullName}
              </button>
            );
          })}
        </div>
      )}
      {hint && <p className="mt-1 text-[11px] text-[#70555E] dark:text-[#C2A4AE]">{hint}</p>}
    </div>
  );
}
