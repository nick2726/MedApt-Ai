'use client';

import React from 'react';
import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from 'lucide-react';

export type StatusTone = 'neutral' | 'info' | 'success' | 'warn' | 'danger';

const badgeStyles: Record<StatusTone, string> = {
  neutral: 'border-[var(--border)] bg-[var(--surface-raised)] text-[var(--foreground)]',
  info: 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800/70 dark:bg-blue-950/50 dark:text-blue-200',
  success: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200',
  warn: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200',
  danger: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200',
};

export function StatusBadge({
  tone = 'neutral',
  children,
  className = '',
}: {
  tone?: StatusTone;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium ${badgeStyles[tone]} ${className}`}>
      {children}
    </span>
  );
}

const alertStyles: Record<StatusTone, string> = {
  neutral: 'border-[var(--border)] bg-[var(--surface-raised)] text-[var(--foreground)]',
  info: 'border-blue-200 bg-blue-50/70 text-slate-900 dark:border-blue-800/70 dark:bg-blue-950/35 dark:text-blue-100',
  success: 'border-emerald-200 bg-emerald-50/70 text-slate-900 dark:border-emerald-800/70 dark:bg-emerald-950/35 dark:text-emerald-100',
  warn: 'border-amber-200 bg-amber-50/80 text-slate-900 dark:border-amber-800/70 dark:bg-amber-950/35 dark:text-amber-100',
  danger: 'border-rose-200 bg-rose-50/80 text-slate-900 dark:border-rose-800/70 dark:bg-rose-950/35 dark:text-rose-100',
};

const alertIconColors: Record<StatusTone, string> = {
  neutral: 'text-[var(--text-muted)]',
  info: 'text-blue-600 dark:text-blue-400',
  success: 'text-emerald-600 dark:text-emerald-400',
  warn: 'text-amber-600 dark:text-amber-400',
  danger: 'text-rose-600 dark:text-rose-400',
};

export function ClinicalAlert({
  tone = 'info',
  title,
  children,
  action,
  role = 'status',
}: {
  tone?: StatusTone;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  role?: 'status' | 'alert';
}) {
  const Icon =
    tone === 'danger' ? ShieldAlert : tone === 'warn' ? AlertTriangle : tone === 'success' ? CheckCircle2 : Info;
  return (
    <div className={`rounded-lg border p-3.5 text-sm ${alertStyles[tone]}`} role={role}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${alertIconColors[tone]}`} aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-sm font-semibold">{title}</p>
            {children && <div className="mt-1 text-xs leading-5 opacity-90">{children}</div>}
          </div>
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
    </div>
  );
}

export function SkeletonBlock({ className = 'h-24 w-full' }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-slate-200 dark:bg-slate-800/70 ${className}`} aria-hidden="true" />;
}

export function EmptyStatePanel({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="surface-card flex flex-col items-center justify-center p-8 text-center">
      {icon && <div className="mb-3 text-[var(--brand)]">{icon}</div>}
      <h3 className="text-sm font-semibold">{title}</h3>
      <p className="mt-1 max-w-md text-xs leading-5 muted-copy">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function CollapsiblePanelSection({
  title,
  subtitle,
  defaultOpen = true,
  badge,
  children,
}: {
  title: string;
  subtitle?: string;
  defaultOpen?: boolean;
  badge?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(defaultOpen);
  return (
    <section className="surface-card overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--surface-raised)]"
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">{title}</span>
            {badge}
          </div>
          {subtitle && <p className="mt-0.5 text-xs muted-copy">{subtitle}</p>}
        </div>
        <span className="font-mono text-xs muted-copy">{open ? '−' : '+'}</span>
      </button>
      {open && <div className="border-t border-[var(--border)] p-4">{children}</div>}
    </section>
  );
}
