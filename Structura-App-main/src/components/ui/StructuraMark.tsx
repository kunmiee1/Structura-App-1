import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Moon, Sun, X } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';

const ICON_SRC = '/assets/aistudio/bcb9004a6_Structuralogoicon_01cfa997.png';
const WORDMARK_SRC = '/assets/aistudio/baf75d7a9_structuralogo_6965ea7d.png';

export type PastelTone = 'rose' | 'sand' | 'lavender' | 'sage' | 'sky' | 'burgundy';

const PASTEL_TAB_CLASSES: Record<PastelTone, string> = {
  rose: 'bg-[#FDF0F3] text-[#9F1F44] border-[#F1D0DA] dark:bg-[#3A1624] dark:text-[#F4B8CA] dark:border-[#5D243A] shadow-xs',
  sand: 'bg-[#FEF4E8] text-[#A4551B] border-[#F3DAC0] dark:bg-[#342316] dark:text-[#F3C99F] dark:border-[#573A24] shadow-xs',
  lavender:
    'bg-[#F4F0FD] text-[#5B3CA6] border-[#DFD5F6] dark:bg-[#271B42] dark:text-[#D9CCFA] dark:border-[#463175] shadow-xs',
  sage: 'bg-[#EEF8F2] text-[#1D6B44] border-[#CFE8D9] dark:bg-[#163022] dark:text-[#9BE2BC] dark:border-[#29553E] shadow-xs',
  sky: 'bg-[#FFFFFF] text-[#3B0E1F] border-[#E8E8EE] dark:bg-[#2D111C] dark:text-[#F8EFF2] dark:border-[#4C1E30] shadow-xs',
  burgundy: 'nav-pill-active border-transparent',
};

const PASTEL_ICON_BADGE: Record<Exclude<PastelTone, 'burgundy'>, string> = {
  rose: 'bg-[#FDE6EC] text-[#A5264F] border-[#F2C6D3] dark:bg-[#3C1524] dark:text-[#F6B4C8] dark:border-[#62233A]',
  sand: 'bg-[#FDEBD6] text-[#B45309] border-[#F2CFA8] dark:bg-[#3A2413] dark:text-[#F6C896] dark:border-[#5F3B1F]',
  lavender:
    'bg-[#EAE2FB] text-[#6D28D9] border-[#D5C6F5] dark:bg-[#2C1D4A] dark:text-[#D7C4FA] dark:border-[#4B337A]',
  sage: 'bg-[#DCF3E6] text-[#15803D] border-[#BBE5CD] dark:bg-[#173626] dark:text-[#92E3B5] dark:border-[#295B41]',
  sky: 'bg-[#F5F5F8] text-[#6F1634] border-[#E8E8EE] dark:bg-[#311A23] dark:text-[#E8D0BA] dark:border-[#4F2A38]',
};

const KPI_SURFACE_CLASS: Record<Exclude<PastelTone, 'burgundy'>, string> = {
  sage: 'section-sage',
  sand: 'section-apricot',
  rose: 'section-rose',
  lavender: 'section-lavender',
  sky: 'bento-card',
};

export function StructuraMark({
  className = 'w-8 h-8',
  tone = 'auto',
}: {
  className?: string;
  tone?: 'dark' | 'light' | 'auto';
}) {
  const [imgErr, setImgErr] = useState(false);

  const filterClass =
    tone === 'light'
      ? 'brightness-0 invert opacity-95'
      : tone === 'auto'
      ? 'dark:brightness-0 dark:invert dark:opacity-95'
      : '';

  if (imgErr) {
    return (
      <span
        className={`${className} rounded-xl bg-gradient-to-br from-[#4B0C23] to-[#A5264F] text-white font-display font-extrabold text-sm inline-flex items-center justify-center shrink-0`}
      >
        S
      </span>
    );
  }

  return (
    <img
      src={ICON_SRC}
      alt="STRUCTURA icon"
      referrerPolicy="no-referrer"
      onError={() => setImgErr(true)}
      className={`${className} object-contain shrink-0 ${filterClass}`}
    />
  );
}

export function StructuraWordmark({
  tone = 'auto',
  heightClass = 'h-7',
}: {
  tone?: 'dark' | 'light' | 'auto';
  heightClass?: string;
}) {
  const [imgErr, setImgErr] = useState(false);

  const filterClass =
    tone === 'light'
      ? 'brightness-0 invert opacity-95'
      : tone === 'auto'
      ? 'dark:brightness-0 dark:invert dark:opacity-95'
      : '';

  if (imgErr) {
    return (
      <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
        <StructuraMark className="w-7 h-7" tone={tone} />
        <span
          className={`font-display text-xl font-extrabold tracking-tight ${
            tone === 'light' ? 'text-[#F7F1E8]' : 'text-[#4B0C23] dark:text-[#F9EFF2]'
          }`}
        >
          STRUCTURA.
        </span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center whitespace-nowrap shrink-0">
      <img
        src={WORDMARK_SRC}
        alt="STRUCTURA"
        referrerPolicy="no-referrer"
        onError={() => setImgErr(true)}
        className={`${heightClass} w-auto object-contain shrink-0 ${filterClass}`}
      />
    </span>
  );
}

export function ThemeTogglePill() {
  const { theme, setTheme } = useTheme();
  return (
    <div
      className="inline-flex items-center p-0.5 sm:p-1 rounded-full bg-[#EFEFF3] dark:bg-[#2B111B] border border-[#DEDEE6] dark:border-[#461D2E] shrink-0"
      role="group"
      aria-label="Theme mode switcher"
    >
      <button
        type="button"
        onClick={() => setTheme('light')}
        title="Light mode"
        aria-label="Switch to light mode"
        className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center transition-all ${
          theme === 'light'
            ? 'bg-[#FFFFFF] text-[#3B0E1F] shadow-sm'
            : 'text-[#70555E] dark:text-[#C6A8B2] hover:text-[#2E0B18] dark:hover:text-white'
        }`}
      >
        <Sun className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
      </button>
      <button
        type="button"
        onClick={() => setTheme('dark')}
        title="Dark mode"
        aria-label="Switch to dark mode"
        className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center transition-all ${
          theme === 'dark'
            ? 'bg-[#6F1634] text-[#F5E8DC] shadow-sm'
            : 'text-[#70555E] dark:text-[#C6A8B2] hover:text-[#2E0B18] dark:hover:text-white'
        }`}
      >
        <Moon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
      </button>
    </div>
  );
}

export interface SegmentedTabItem<T extends string = string> {
  value: T;
  label: string;
  count?: number;
  tone?: PastelTone;
}

export function SegmentedTabs<T extends string>({
  items,
  value,
  onChange,
  tone = 'rose',
  size = 'sm',
  className = '',
}: {
  items: readonly SegmentedTabItem<T>[];
  value: T;
  onChange: (val: T) => void;
  tone?: PastelTone;
  size?: 'xs' | 'sm';
  className?: string;
}) {
  const padClass = size === 'xs' ? 'px-3 py-1 text-xs' : 'px-3.5 py-1.5 text-xs sm:text-sm';
  return (
    <div
      className={`inline-flex items-center gap-1 p-1 tab-track overflow-x-auto no-scrollbar max-w-full ${className}`}
      role="tablist"
    >
      {items.map((it) => {
        const active = value === it.value;
        const activeTone = it.tone ?? tone;
        return (
          <button
            key={it.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(it.value)}
            className={`${padClass} font-semibold rounded-full border transition-all whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              active
                ? PASTEL_TAB_CLASSES[activeTone]
                : 'border-transparent text-[#6C4754] dark:text-[#CFAEB8] hover:text-[#4B0C23] dark:hover:text-white hover:bg-white/55 dark:hover:bg-[#3A0E1F]/55'
            }`}
          >
            <span>{it.label}</span>
            {typeof it.count === 'number' && (
              <span
                className={`text-[11px] font-bold tabular-nums px-1.5 py-0.2 rounded-full ${
                  active ? 'bg-black/5 dark:bg-white/10' : 'opacity-70'
                }`}
              >
                {it.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export interface OptionPillItem<T extends string = string> {
  value: T;
  label: string;
  tone?: Exclude<PastelTone, 'burgundy'>;
  hint?: string;
}

export function OptionPills<T extends string>({
  items,
  value,
  onChange,
  defaultTone = 'rose',
  columns,
}: {
  items: readonly OptionPillItem<T>[];
  value: T;
  onChange: (val: T) => void;
  defaultTone?: Exclude<PastelTone, 'burgundy'>;
  columns?: 2 | 3 | 4;
}) {
  const gridClass =
    columns === 2
      ? 'grid grid-cols-2 gap-2'
      : columns === 3
      ? 'grid grid-cols-2 sm:grid-cols-3 gap-2'
      : columns === 4
      ? 'grid grid-cols-2 sm:grid-cols-4 gap-2'
      : 'flex flex-wrap gap-2';

  return (
    <div className={gridClass} role="radiogroup">
      {items.map((it) => {
        const active = value === it.value;
        const t = it.tone ?? defaultTone;
        return (
          <button
            key={it.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(it.value)}
            className={`px-3 py-2 rounded-xl border text-left transition-all ${
              active
                ? `${PASTEL_TAB_CLASSES[t]} ring-1 ring-[#A5264F]/25 dark:ring-[#D6B08A]/30`
                : 'input-surface hover:border-[#A5264F]/50 dark:hover:border-[#D6B08A]/50'
            }`}
          >
            <p className="text-xs sm:text-sm font-semibold leading-tight truncate">{it.label}</p>
            {it.hint && <p className="text-[11px] opacity-75 mt-0.5 truncate">{it.hint}</p>}
          </button>
        );
      })}
    </div>
  );
}

export function ToggleSwitch({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`w-full px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-3 text-left transition-colors ${
        checked
          ? 'bg-[#FBEAEF]/75 border-[#F1C7D4] dark:bg-[#3A1120] dark:border-[#752742]'
          : 'input-surface'
      }`}
    >
      <div className="min-w-0">
        <p className="text-sm font-semibold text-[#4B0C23] dark:text-[#F9EFF2] truncate">{label}</p>
        {hint && (
          <p className="text-xs text-[#6C4754] dark:text-[#CFAEB8] truncate">{hint}</p>
        )}
      </div>
      <span
        className={`w-10 h-6 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
          checked
            ? 'bg-gradient-to-r from-[#4B0C23] to-[#A5264F]'
            : 'bg-[#D9BDC4] dark:bg-[#592236]'
        }`}
      >
        <span
          className={`w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
            checked ? 'translate-x-4' : 'translate-x-0'
          }`}
        />
      </span>
    </button>
  );
}

export function SlideOverDrawer({
  open,
  onClose,
  title,
  subtitle,
  icon: Icon,
  tone = 'rose',
  maxWidth = 'sm:max-w-lg',
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: React.ComponentType<{ className?: string }>;
  tone?: Exclude<PastelTone, 'burgundy'>;
  maxWidth?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end bg-[#1F050E]/55 backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`drawer-panel w-full ${maxWidth} drawer-surface border shadow-2xl flex flex-col max-h-[92vh] sm:max-h-none sm:h-[calc(100vh-1.5rem)] sm:my-3 sm:mr-3 rounded-t-3xl sm:rounded-3xl overflow-hidden text-[#3D081C] dark:text-[#F9EFF2]`}
      >
        {/* Mobile Sheet Handle */}
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center drawer-header-surface">
          <span className="w-10 h-1 rounded-full bg-[#C9A8B2] dark:bg-[#6E3046]" />
        </div>

        {/* Sleek Tinted Header */}
        <div className="px-5 py-4 border-b drawer-header-surface flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {Icon && (
              <span
                className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${PASTEL_ICON_BADGE[tone]}`}
              >
                <Icon className="w-5 h-5" />
              </span>
            )}
            <div className="min-w-0">
              <h3 className="font-display text-base sm:text-lg font-bold text-[#4B0C23] dark:text-[#F9EFF2] truncate">
                {title}
              </h3>
              {subtitle && (
                <p className="text-xs text-[#6C4754] dark:text-[#CFAEB8] truncate">{subtitle}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-[#6C4754] dark:text-[#CFAEB8] hover:text-[#4B0C23] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors shrink-0"
            aria-label="Close drawer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">{children}</div>

        {/* Optional Sticky Footer */}
        {footer && (
          <div className="px-5 py-3.5 border-t border-[#E3CBD1] dark:border-[#4E1B2E] bg-[#F8EFF1]/90 dark:bg-[#290814]/95 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export interface BentoKpiItem {
  label: string;
  value: string | number;
  leftLabel: string;
  leftVal: string | number;
  rightLabel: string;
  rightVal: string | number;
  ratio: number;
  color: string;
  icon: React.ComponentType<{ className?: string }>;
  featured?: boolean;
  tone?: Exclude<PastelTone, 'burgundy'>;
  highlightNote?: string;
  onClick?: () => void;
}

const KPI_DEFAULT_TONES: Exclude<PastelTone, 'burgundy'>[] = ['sage', 'sand', 'lavender', 'rose'];

export function BentoKpiRow({ items }: { items: BentoKpiItem[] }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {items.map((k, idx) => {
        const Icon = k.icon;
        const badgeTone = k.tone ?? KPI_DEFAULT_TONES[idx % KPI_DEFAULT_TONES.length];
        const surfaceClass = KPI_SURFACE_CLASS[badgeTone] || 'bento-card';

        return (
          <div
            key={k.label}
            onClick={k.onClick}
            className={`${surfaceClass} p-5 sm:p-6 flex flex-col justify-between gap-4 ${
              k.onClick
                ? 'cursor-pointer hover:-translate-y-0.5 hover:shadow-md transition-all'
                : ''
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#6C525B] dark:text-[#C6A8B2] truncate">
                  {k.label}
                </p>
                <p className="mt-2 text-2xl sm:text-[28px] font-semibold text-[#2E0B18] dark:text-[#F8EFF2] tabular-nums tracking-tight leading-none truncate">
                  {k.value}
                </p>
              </div>
              <span
                className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${PASTEL_ICON_BADGE[badgeTone]}`}
              >
                <Icon className="w-[18px] h-[18px]" />
              </span>
            </div>

            <div className="pt-3 border-t border-black/5 dark:border-white/10 flex items-center justify-between gap-2 text-xs text-[#6C525B] dark:text-[#C6A8B2] tabular-nums">
              <span className="truncate">
                {k.leftLabel}{' '}
                <strong className="text-[#2E0B18] dark:text-[#F8EFF2] font-semibold">
                  {k.leftVal}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1 truncate shrink-0">
                <strong className="text-[#2E0B18] dark:text-[#F8EFF2] font-semibold">
                  {k.rightVal}
                </strong>
                {k.onClick && <ArrowUpRight className="w-3.5 h-3.5 text-[#8F2246] dark:text-[#D6B08A]" />}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#230510]/60 backdrop-blur-[3px] p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidth} bento-card shadow-2xl overflow-hidden text-[#3D081C] dark:text-[#F9EFF2]`}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b drawer-header-surface">
          <h3 className="font-display text-base sm:text-lg font-bold text-[#4B0C23] dark:text-[#F9EFF2]">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-[#6C4754] dark:text-[#CFAEB8] hover:text-[#4B0C23] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 sm:p-6 max-h-[82vh] overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function StatusText({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
}) {
  const toneClass = {
    neutral: 'text-[#6C4754] dark:text-[#CFAEB8]',
    success: 'text-emerald-800 dark:text-emerald-400',
    warning: 'text-amber-800 dark:text-amber-300',
    danger: 'text-[#A5264F] dark:text-[#F48FB1]',
    info: 'text-[#6F1634] dark:text-[#D6B08A]',
  }[tone];
  return <span className={`text-xs sm:text-sm font-semibold capitalize ${toneClass}`}>{label}</span>;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="bento-card p-8 sm:p-10 text-center">
      <h4 className="font-display text-lg font-bold text-[#4B0C23] dark:text-[#F9EFF2]">{title}</h4>
      <p className="mt-2 text-sm sm:text-base text-[#6C4754] dark:text-[#CFAEB8] max-w-md mx-auto">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 px-5 py-2.5 text-sm font-semibold btn-burgundy rounded-full whitespace-nowrap"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
