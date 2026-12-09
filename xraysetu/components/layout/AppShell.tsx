'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Cpu,
  Database,
  FlaskConical,
  FolderKanban,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  PlusCircle,
  Search,
  Settings,
  X,
} from 'lucide-react';
import useAuth, { hasAdminAccess } from '@/hooks/useAuth';
import ThemeToggle from '@/components/ui/ThemeToggle';
import Footer from '@/components/ui/Footer';

interface NavEntry {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'Workspace' | 'Research' | 'Administration';
  matchPrefixes?: string[];
}

const PUBLIC_PATHS = new Set([
  '/',
  '/about',
  '/login',
  '/register',
  '/contact',
  '/auth/google/callback',
]);

const NAV_ITEMS: NavEntry[] = [
  // Workspace
  { name: 'Overview', href: '/dashboard', icon: LayoutDashboard, group: 'Workspace' },
  {
    name: 'New Analysis',
    href: '/dashboard/analysis/new',
    icon: PlusCircle,
    group: 'Workspace',
    matchPrefixes: ['/dashboard/analysis', '/analyze'],
  },
  {
    name: 'Case Library',
    href: '/dashboard/cases',
    icon: FolderKanban,
    group: 'Workspace',
    matchPrefixes: ['/dashboard/cases', '/result'],
  },
  {
    name: 'Review Queue',
    href: '/dashboard/reviews',
    icon: ClipboardCheck,
    group: 'Workspace',
    matchPrefixes: ['/dashboard/reviews', '/review-queue'],
  },
  // Research
  {
    name: 'Evidence Explorer',
    href: '/dashboard/evidence',
    icon: BookOpen,
    group: 'Research',
    matchPrefixes: ['/dashboard/evidence'],
  },
  {
    name: 'Evaluation Study',
    href: '/dashboard/evaluation-study',
    icon: FlaskConical,
    group: 'Research',
    matchPrefixes: ['/dashboard/evaluation-study'],
  },
  {
    name: 'Research Analytics',
    href: '/dashboard/analytics',
    icon: BarChart3,
    group: 'Research',
    matchPrefixes: ['/dashboard/analytics', '/evaluation'],
  },
  {
    name: 'Model Information',
    href: '/dashboard/models',
    icon: Cpu,
    group: 'Research',
    matchPrefixes: ['/dashboard/models', '/diagnostic'],
  },
  // Administration (Admin / Reviewer / Staff only)
  {
    name: 'Knowledge Base',
    href: '/dashboard/knowledge-base',
    icon: Database,
    group: 'Administration',
    matchPrefixes: ['/dashboard/knowledge-base', '/knowledge-base'],
  },
  {
    name: 'Audit Logs',
    href: '/dashboard/audit',
    icon: History,
    group: 'Administration',
    matchPrefixes: ['/dashboard/audit'],
  },
  {
    name: 'Settings',
    href: '/dashboard/settings',
    icon: Settings,
    group: 'Administration',
    matchPrefixes: ['/dashboard/settings'],
  },
];

function resolveBreadcrumbTitle(pathname: string): string {
  if (pathname === '/dashboard') return 'Overview';
  if (pathname.startsWith('/dashboard/analysis')) return 'New Analysis';
  if (pathname.startsWith('/dashboard/cases/') && pathname !== '/dashboard/cases') return 'Clinical Workspace';
  if (pathname === '/dashboard/cases') return 'Case Library';
  if (pathname.startsWith('/dashboard/reviews') || pathname === '/review-queue') return 'Review Queue';
  if (pathname.startsWith('/dashboard/evidence')) return 'Evidence Explorer';
  if (pathname.startsWith('/dashboard/evaluation-study')) return 'Evaluation Study';
  if (pathname.startsWith('/dashboard/analytics') || pathname === '/evaluation') return 'Research Analytics';
  if (pathname.startsWith('/dashboard/models') || pathname === '/diagnostic') return 'Model Information';
  if (pathname.startsWith('/dashboard/knowledge-base') || pathname === '/knowledge-base') return 'Knowledge Base';
  if (pathname.startsWith('/dashboard/audit')) return 'Audit Logs';
  if (pathname.startsWith('/dashboard/settings')) return 'Settings';
  if (pathname === '/analyze') return 'New Analysis';
  if (pathname === '/result') return 'Clinical Workspace';
  if (pathname === '/demo') return 'Interactive Demo';
  return 'Workspace';
}

function PublicNavbar() {
  const { isAuthenticatedUser, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex shrink-0 items-center gap-2.5">
          <Image src="/logo3.png" alt="MedAdapt AI Logo" width={28} height={28} className="rounded" />
          <span className="text-sm font-semibold tracking-tight">MedAdapt AI</span>
        </Link>

        <nav aria-label="Public navigation" className="hidden items-center gap-6 text-sm muted-copy sm:flex">
          <Link href="/about" className="transition-colors hover:text-[var(--foreground)]">
            About
          </Link>
          <Link href="/#how-it-works" className="transition-colors hover:text-[var(--foreground)]">
            How It Works
          </Link>
          <Link href="/demo" className="transition-colors hover:text-[var(--foreground)]">
            Live Demo
          </Link>
        </nav>

        <div className="flex items-center gap-2">
          <div className="hidden sm:block">
            <ThemeToggle />
          </div>

          {isAuthenticatedUser ? (
            <>
              <Link href="/dashboard" className="primary-action min-h-[36px] px-3 py-1.5 text-xs">
                Dashboard
              </Link>
              <button
                type="button"
                onClick={() => void logout()}
                className="secondary-action hidden min-h-[36px] px-3 py-1.5 text-xs sm:inline-flex"
              >
                Sign Out
              </button>
            </>
          ) : (
            <>
              <Link href="/login" className="secondary-action min-h-[36px] px-3 py-1.5 text-xs">
                Sign In
              </Link>
              <Link href="/register" className="primary-action min-h-[36px] px-3 py-1.5 text-xs">
                Get Started
              </Link>
            </>
          )}

          <button
            type="button"
            onClick={() => setMobileMenuOpen((open) => !open)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[var(--border)] text-[var(--foreground)] hover:bg-[var(--surface-raised)] sm:hidden"
            aria-label="Toggle public navigation"
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="h-4 w-4" aria-hidden="true" /> : <Menu className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen ? (
        <div className="border-t border-[var(--border)] bg-[var(--surface)] px-4 py-3 sm:hidden">
          <nav aria-label="Mobile public navigation" className="flex flex-col gap-1">
            <Link
              href="/about"
              onClick={() => setMobileMenuOpen(false)}
              className="flex min-h-[44px] items-center rounded-md px-3 text-sm font-medium text-[var(--foreground)] hover:bg-[var(--surface-raised)]"
            >
              About
            </Link>
            <Link
              href="/#how-it-works"
              onClick={() => setMobileMenuOpen(false)}
              className="flex min-h-[44px] items-center rounded-md px-3 text-sm font-medium text-[var(--foreground)] hover:bg-[var(--surface-raised)]"
            >
              How It Works
            </Link>
            <Link
              href="/demo"
              onClick={() => setMobileMenuOpen(false)}
              className="flex min-h-[44px] items-center rounded-md px-3 text-sm font-medium text-[var(--brand)] hover:bg-[var(--surface-raised)]"
            >
              Live Demo
            </Link>
            <div className="mt-2 flex items-center justify-between border-t border-[var(--border)] pt-3">
              <span className="text-xs muted-copy">Appearance</span>
              <ThemeToggle />
            </div>
            {isAuthenticatedUser ? (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void logout();
                }}
                className="secondary-action mt-2 w-full justify-center min-h-[44px] text-xs"
              >
                Sign Out
              </button>
            ) : null}
          </nav>
        </div>
      ) : null}
    </header>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = (usePathname() || '/').replace(/\/$/, '') || '/';
  const router = useRouter();
  const { isAuthenticatedUser, user, logout } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [caseQuery, setCaseQuery] = useState('');

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem('medadapt_sidebar_collapsed') === 'true');
    } catch {
      /* ignore */
    }
  }, []);

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem('medadapt_sidebar_collapsed', String(next));
    } catch {
      /* ignore */
    }
  };

  const handleCaseSearch = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = caseQuery.trim();
    if (!cleaned) return;
    setCaseQuery('');
    router.push(`/dashboard/cases/${encodeURIComponent(cleaned)}`);
  };

  const isPublic = PUBLIC_PATHS.has(pathname);

  if (isPublic) {
    return (
      <div className="flex min-h-screen flex-col bg-[var(--background)] text-[var(--foreground)]">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-[var(--brand)] focus:px-3 py-2 text-xs font-medium text-white"
        >
          Skip to main content
        </a>
        <PublicNavbar />
        <main id="main-content" className="flex-1">
          {children}
        </main>
        <Footer />
      </div>
    );
  }

  const showAdmin = hasAdminAccess(user);
  const groups = (showAdmin
    ? ['Workspace', 'Research', 'Administration']
    : ['Workspace', 'Research']) as ReadonlyArray<'Workspace' | 'Research' | 'Administration'>;
  const currentTitle = resolveBreadcrumbTitle(pathname);

  const isEntryActive = (entry: NavEntry) => {
    if (entry.href === '/dashboard') return pathname === '/dashboard';
    if (pathname === entry.href) return true;
    return Boolean(entry.matchPrefixes?.some((prefix) => pathname.startsWith(prefix)));
  };

  const renderSidebarLinks = (isMobile = false) => (
    <div className="space-y-5">
      {groups.map((group) => {
        const items = NAV_ITEMS.filter((item) => item.group === group);
        return (
          <div key={group}>
            {(!collapsed || isMobile) && (
              <p className="mb-1.5 px-2.5 text-[11px] font-medium uppercase tracking-wider text-[var(--text-subtle)]">
                {group}
              </p>
            )}
            <ul className="space-y-0.5">
              {items.map((item) => {
                const Icon = item.icon;
                const active = isEntryActive(item);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => isMobile && setMobileOpen(false)}
                      title={collapsed && !isMobile ? item.name : undefined}
                      aria-current={active ? 'page' : undefined}
                      className={`flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors ${
                        active
                          ? 'bg-[var(--brand)]/10 text-[var(--brand)]'
                          : 'muted-copy hover:bg-[var(--surface-raised)] hover:text-[var(--foreground)]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {(!collapsed || isMobile) && <span className="truncate">{item.name}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );

  const renderSidebarBottom = (isMobile = false) => (
    <div className="space-y-2.5 border-t border-[var(--border)] p-3">
      {isAuthenticatedUser && (!collapsed || isMobile) && (
        <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-2 text-xs">
          <div className="truncate font-semibold">{user?.username || user?.name || 'Clinician'}</div>
          <div className="capitalize muted-copy">{user?.role || 'clinician'}</div>
        </div>
      )}
      <div className={`flex ${collapsed && !isMobile ? 'flex-col items-center gap-2' : 'items-center justify-between gap-2'}`}>
        {(!collapsed || isMobile) && <ThemeToggle className="flex-1 justify-center" />}
        {isAuthenticatedUser && (
          <button
            type="button"
            onClick={() => void logout()}
            aria-label="Logout"
            title="Logout"
            className="secondary-action px-2.5 py-1.5 text-xs"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            {(!collapsed || isMobile) && <span className="ml-1.5">Logout</span>}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col bg-[var(--background)] text-[var(--foreground)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-[var(--brand)] focus:px-3 py-2 text-xs font-medium text-white"
      >
        Skip to main content
      </a>

      <div className="flex flex-1">
        {/* Desktop Collapsible Sidebar */}
        <aside
          aria-label="Primary application navigation"
          className={`hidden shrink-0 flex-col border-r border-[var(--border)] bg-[var(--surface)] transition-all duration-150 md:flex ${
            collapsed ? 'w-16' : 'w-60'
          }`}
        >
          <div className="flex h-14 items-center justify-between border-b border-[var(--border)] px-3">
            <Link href="/dashboard" className="flex items-center gap-2 overflow-hidden">
              <Image src="/logo3.png" alt="MedAdapt AI Logo" width={26} height={26} className="shrink-0 rounded" />
              {!collapsed && <span className="truncate text-sm font-semibold tracking-tight">MedAdapt AI</span>}
            </Link>
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="rounded-md p-1.5 muted-copy hover:bg-[var(--surface-raised)] hover:text-[var(--foreground)]"
            >
              {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-2.5 py-4">{renderSidebarLinks(false)}</div>
          {renderSidebarBottom(false)}
        </aside>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true" aria-label="Mobile navigation">
            <div className="fixed inset-0 bg-slate-950/40" onClick={() => setMobileOpen(false)} />
            <div className="relative z-10 flex w-64 flex-col border-r border-[var(--border)] bg-[var(--surface)]">
              <div className="flex h-14 items-center justify-between border-b border-[var(--border)] px-4">
                <span className="text-sm font-semibold">MedAdapt AI</span>
                <button type="button" onClick={() => setMobileOpen(false)} aria-label="Close navigation menu" className="rounded p-1 muted-copy">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto px-3 py-4">{renderSidebarLinks(true)}</div>
              {renderSidebarBottom(true)}
            </div>
          </div>
        )}

        {/* Main Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)] px-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="rounded-md p-1.5 hover:bg-[var(--surface-raised)] md:hidden"
                aria-label="Open navigation menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs">
                <Link href="/dashboard" className="muted-copy hover:underline">
                  Dashboard
                </Link>
                <span className="muted-copy">/</span>
                <span className="truncate font-semibold">{currentTitle}</span>
              </nav>
            </div>

            {isAuthenticatedUser && (
              <form onSubmit={handleCaseSearch} className="hidden items-center sm:flex">
                <label htmlFor="global-case-search" className="sr-only">Open case by Case ID</label>
                <div className="relative flex items-center">
                  <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 muted-copy" aria-hidden="true" />
                  <input
                    id="global-case-search"
                    value={caseQuery}
                    onChange={(e) => setCaseQuery(e.target.value)}
                    placeholder="Jump to Case ID…"
                    className="field-control w-48 py-1 pl-8 pr-2 text-xs"
                  />
                </div>
              </form>
            )}
          </header>

          <main id="main-content" className="flex-1">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
