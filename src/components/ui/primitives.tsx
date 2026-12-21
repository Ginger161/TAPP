import React from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, AlertCircle, type LucideIcon } from 'lucide-react';
import type { StockStatus } from '@/lib/stock';

export function cx(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(' ');
}

// ---------------------------------------------------------------- Buttons

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
const BUTTON: Record<ButtonVariant, string> = {
  primary: 'bg-tycoon-red text-white hover:bg-tycoon-red-hover shadow-sm',
  secondary: 'bg-surface text-ink border border-line hover:bg-canvas',
  ghost: 'text-ink-soft hover:bg-canvas',
  danger: 'bg-surface text-alert-red border border-alert-red/40 hover:bg-alert-red-soft',
};

export function buttonClass(variant: ButtonVariant = 'primary', size: 'md' | 'lg' | 'sm' = 'md', full = false) {
  return cx(
    'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors select-none',
    'disabled:opacity-50 disabled:pointer-events-none',
    size === 'lg' && 'min-h-14 px-6 text-base',
    size === 'md' && 'min-h-11 px-4 text-sm',
    size === 'sm' && 'min-h-9 px-3 text-sm',
    full && 'w-full',
    BUTTON[variant],
  );
}

export function Button({
  variant = 'primary', size = 'md', full, className, ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: 'md' | 'lg' | 'sm'; full?: boolean }) {
  return <button type="button" {...props} className={cx(buttonClass(variant, size, full), className)} />;
}

export function ButtonLink({
  variant = 'primary', size = 'md', full, className, ...props
}: React.ComponentProps<typeof Link> & { variant?: ButtonVariant; size?: 'md' | 'lg' | 'sm'; full?: boolean }) {
  return <Link {...props} className={cx(buttonClass(variant, size, full), className)} />;
}

// ---------------------------------------------------------------- Layout

export function Card({ className, children, as: Tag = 'section', ...rest }: React.HTMLAttributes<HTMLElement> & { as?: 'section' | 'div' | 'article' | 'li' }) {
  return <Tag {...rest} className={cx('rounded-2xl border border-line bg-surface', className)}>{children}</Tag>;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function SectionTitle({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-base font-bold text-ink">{children}</h2>
      {aside}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-line bg-surface px-6 py-10 text-center">
      <Icon className="text-ink-muted" size={28} aria-hidden />
      <p className="font-semibold text-ink">{title}</p>
      {children && <div className="max-w-sm text-sm text-ink-muted">{children}</div>}
    </div>
  );
}

export function StatTile({ label, value, hint, tone = 'neutral', icon: Icon }: {
  label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: 'neutral' | 'good' | 'bad'; icon?: LucideIcon;
}) {
  return (
    <div className={cx(
      'flex min-w-0 flex-col gap-1 rounded-2xl border p-4',
      tone === 'neutral' && 'border-line bg-surface',
      tone === 'good' && 'border-status-green/25 bg-status-green-soft',
      tone === 'bad' && 'border-alert-red/25 bg-alert-red-soft',
    )}>
      <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
        {Icon && <Icon size={14} aria-hidden />}{label}
      </span>
      <span className={cx('figure truncate text-xl font-bold sm:text-2xl', tone === 'good' && 'text-status-green', tone === 'bad' && 'text-alert-red')}>{value}</span>
      {hint && <span className="text-xs text-ink-muted">{hint}</span>}
    </div>
  );
}

// ---------------------------------------------------------------- Status

const STATUS_META: Record<StockStatus, { label: string; icon: LucideIcon; pill: string; fill: string; text: string }> = {
  Red: { label: 'Red', icon: AlertTriangle, pill: 'bg-alert-red text-white', fill: 'bg-alert-red', text: 'text-alert-red' },
  Yellow: { label: 'Yellow', icon: AlertCircle, pill: 'bg-status-yellow-soft text-status-yellow border border-status-yellow/30', fill: 'bg-status-yellow', text: 'text-status-yellow' },
  Green: { label: 'Green', icon: CheckCircle2, pill: 'bg-status-green-soft text-status-green border border-status-green/25', fill: 'bg-status-green', text: 'text-status-green' },
};

export function statusMeta(status: StockStatus) {
  return STATUS_META[status];
}

/** Urgency pill: icon + word, never colour alone (outdoor glare, colour-blind users). */
export function StatusPill({ status, critical, className }: { status: StockStatus; critical?: boolean; className?: string }) {
  const m = STATUS_META[status];
  const Icon = m.icon;
  return (
    <span className={cx('inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold', m.pill, className)}>
      <Icon size={13} aria-hidden />
      {critical && status === 'Red' ? 'Urgent' : m.label}
    </span>
  );
}

// ---------------------------------------------------------------- Forms

export const inputClass = cx(
  'block w-full min-h-12 rounded-xl border border-line bg-surface px-3.5 text-base text-ink',
  'placeholder:text-ink-muted/70 focus:border-tycoon-red focus:outline-none focus:ring-2 focus:ring-tycoon-red/20',
  'aria-[invalid=true]:border-alert-red aria-[invalid=true]:ring-alert-red/20 disabled:bg-canvas',
);

export function Field({ id, label, hint, error, children, className }: {
  id: string; label: React.ReactNode; hint?: React.ReactNode; error?: string; children: React.ReactNode; className?: string;
}) {
  return (
    <div className={cx('min-w-0', className)}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-ink-soft">{label}</label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-sm font-medium text-alert-red">{error}</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-ink-muted">{hint}</p>
      ) : null}
    </div>
  );
}

/** Numeric input with the decimal keypad on phones. Accepts "1,500" style typing. */
export function NumberInput({ id, error, prefix, suffix, className, ...props }: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'prefix'> & {
  id: string; error?: string; prefix?: string; suffix?: string;
}) {
  return (
    <div className="relative">
      {prefix && <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center font-semibold text-ink-muted" aria-hidden>{prefix}</span>}
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        enterKeyHint="next"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        {...props}
        className={cx(inputClass, 'figure', prefix && 'pl-8', suffix && 'pr-10', className)}
      />
      {suffix && <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-sm font-semibold text-ink-muted" aria-hidden>{suffix}</span>}
    </div>
  );
}

export function Select({ id, error, options, placeholder, className, ...props }: React.SelectHTMLAttributes<HTMLSelectElement> & {
  id: string; error?: string; options: { value: string; label: string }[]; placeholder?: string;
}) {
  return (
    <div className="relative">
      <select
        id={id}
        aria-invalid={error ? true : undefined}
        {...props}
        className={cx(inputClass, 'appearance-none pr-10', className)}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <svg className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-ink-muted" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m6 9 6 6 6-6" /></svg>
    </div>
  );
}

/** Segmented control for short option sets (timeframes, tabs). Scrolls sideways on narrow screens. */
export function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="-mx-1 flex max-w-full gap-1 overflow-x-auto rounded-xl bg-canvas p-1 [scrollbar-width:none]">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'min-h-9 shrink-0 rounded-lg px-3 text-sm font-semibold transition-colors',
            value === o.value ? 'bg-surface text-tycoon-red shadow-sm' : 'text-ink-muted hover:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
