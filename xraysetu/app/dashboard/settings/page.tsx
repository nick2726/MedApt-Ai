'use client';

import Link from 'next/link';
import { Lock, Settings } from 'lucide-react';
import ProtectedRoute from '@/components/ProtectedRoute';
import IntegrationStatusPanel from '@/components/ui/IntegrationStatusPanel';
import ThemeToggle from '@/components/ui/ThemeToggle';
import { ClinicalAlert } from '@/components/ui/DesignPrimitives';
import useAuth, { hasAdminAccess } from '@/hooks/useAuth';

function SettingsContent() {
  const { user } = useAuth();
  const isAdmin = hasAdminAccess(user);

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <ClinicalAlert
          tone="warn"
          title="Administrator or Reviewer Access Required"
          action={<Link href="/dashboard" className="secondary-action px-3 py-1.5 text-xs">Back to Overview</Link>}
        >
          <span className="inline-flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            Platform integration and system configuration controls are restricted to reviewer and administrator accounts.
          </span>
        </ClinicalAlert>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Settings className="h-6 w-6 text-[var(--brand)]" aria-hidden="true" />
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Settings &amp; Integrations</h1>
          </div>
          <p className="mt-1 text-sm muted-copy">
            Inspect active server integrations, security controls, and appearance preferences.
          </p>
        </div>
        <Link href="/diagnostic" className="secondary-action px-3.5 py-2 text-xs">
          API &amp; CORS Diagnostics
        </Link>
      </div>

      <section className="surface-card space-y-3 p-5">
        <h2 className="text-sm font-semibold">Workspace Appearance &amp; Security Posture</h2>
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-4 text-xs">
          <div>
            <strong className="block">Color Theme</strong>
            <span className="muted-copy">Switch between light enterprise mode and darker radiograph inspection mode.</span>
          </div>
          <ThemeToggle />
        </div>
        <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-4 text-xs">
          <strong className="block">Authentication Controls</strong>
          <span className="muted-copy">
            Session authentication uses server-issued HttpOnly JWT cookies with CSRF validation on unsafe requests.
          </span>
        </div>
      </section>

      <IntegrationStatusPanel />
    </div>
  );
}

export default function SettingsPage() {
  return (
    <ProtectedRoute>
      <SettingsContent />
    </ProtectedRoute>
  );
}
