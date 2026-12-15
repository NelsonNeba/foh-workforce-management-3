import { createFileRoute, Link, Outlet, redirect, useNavigate, useRouterState } from '@tanstack/react-router';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import {
  Activity,
  CalendarDays,
  CalendarRange,
  ClipboardCheck,
  FileText,
  HeartPulse,
  LayoutGrid,
  LogOut,
  Lock,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Smartphone,
  Sparkles,
  Sun,
  UserPlus,
} from 'lucide-react';
import { loginHref } from 'zitejs/start';
import { BUILD } from '../build-info';
import { logout } from 'zitejs/auth';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@project/components/ui/sheet';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@project/components/ui/alert-dialog';
import { cn } from '@project/components/lib/utils';
import { meQuery, visualLayoutQuery } from '../lib/queries';
import type { VisualScreen } from '../lib/visual-layout.functions';
import { clearIdentityCache, writeIdentityCache } from '../lib/identity-cache';
import { setVenueOffset } from '../lib/rota';
import { VENUE_NAME } from '../lib/types';

export const Route = createFileRoute('/_app')({
  ssr: 'data-only',
  beforeLoad: async ({ context, location }) => {
    if (!context.user) throw redirect({ href: loginHref(location.href), reloadDocument: true });
    // No identity read here at all. It used to block this route, and prefetching it only helped a client that
    // hydrates with an empty cache, so it cost the document itself 1.5 s on a cold backend and bought nothing.
    // The layout reads it, seeded from the browser's last answer; the admin gate lives there too.
    return { user: context.user };
  },
  component: Layout,
});

type NavItem = { to: string; label: string; icon: typeof LayoutGrid };

/** Grouped by what a manager is doing, and each label matches the page's own title. */
const ADMIN_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: 'Scheduling',
    items: [
      { to: '/daily', label: 'Day Board', icon: Sun },
      { to: '/schedule', label: 'Schedule', icon: LayoutGrid },
      { to: '/weekly', label: 'Weekly Roster', icon: CalendarRange },
      { to: '/auto-schedule', label: 'Auto Schedule', icon: Sparkles },
    ],
  },
  {
    label: 'Leave & Pay',
    items: [
      { to: '/sick', label: 'Absence Log', icon: HeartPulse },
      { to: '/leave-plan', label: 'Leave Plan', icon: CalendarRange },
      { to: '/ph', label: 'PH & Lieu Ledger', icon: CalendarDays },
      { to: '/timesheet', label: 'Timesheet', icon: FileText },
    ],
  },
  {
    label: 'Admin',
    items: [
      { to: '/onboarding', label: 'Onboarding', icon: UserPlus },
      { to: '/appraisals', label: 'Appraisals', icon: ClipboardCheck },
      { to: '/analytics', label: 'Insights', icon: Activity },
      { to: '/setup', label: 'Setup', icon: Settings },
    ],
  },
];

const ALL_ITEMS: NavItem[] = [...ADMIN_GROUPS.flatMap(g => g.items), { to: '/me', label: 'My Shifts', icon: Smartphone }];

/** Tracks the browser's online state so the shell can say when the roster on screen may be stale. */
function useOnline() {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  return online;
}

/** Light/dark, persisted per device. __root applies it before first paint so there is no flash. */
function useTheme() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    setDark(document.documentElement.classList.contains('dark'));
  }, []);
  const toggle = () => {
    const next = !document.documentElement.classList.contains('dark');
    document.documentElement.classList.toggle('dark', next);
    try {
      localStorage.setItem('d3-theme', next ? 'dark' : 'light');
    } catch {
      /* private mode: the toggle still works for this page */
    }
    setDark(next);
  };
  return { dark, toggle };
}

/** Sidebar width, persisted per device like the theme; read on first render so the rail opens correct. */
function useCollapsed() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem('d3-sidebar') === 'collapsed';
    } catch {
      return false;
    }
  });
  const toggle = () =>
    setCollapsed(current => {
      try {
        localStorage.setItem('d3-sidebar', current ? 'open' : 'collapsed');
      } catch {
        /* private mode */
      }
      return !current;
    });
  return { collapsed, toggle };
}

function SignOutButton({ className }: { className?: string }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <button type="button" className={className}>
          <LogOut className="h-3.5 w-3.5 shrink-0" />
          <span>Sign out</span>
        </button>
      </AlertDialogTrigger>
      <AlertDialogContent className="rounded-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>Sign out of the roster?</AlertDialogTitle>
          <AlertDialogDescription>You will need to sign in again to see the schedule.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="h-11 rounded-full sm:h-9">Stay signed in</AlertDialogCancel>
          <AlertDialogAction
            className="h-11 rounded-full sm:h-9"
            onClick={() => {
              clearIdentityCache();
              void logout();
            }}
          >
            Sign out
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function Layout() {
  const { data: me } = useSuspenseQuery(meQuery);
  // The server reads utcOffset from Roster Settings; the browser needs the same value or the two
  // disagree about "today" around midnight.
  useEffect(() => setVenueOffset(me.utcOffset), [me.utcOffset]);
  // Remember who this browser is, so the next reload draws the nav before the network answers.
  useEffect(() => writeIdentityCache(me), [me]);
  const path = useRouterState({ select: s => s.location.pathname });
  const visualScreen: VisualScreen = path.startsWith('/daily') ? 'day-board' : path.startsWith('/weekly') ? 'weekly-roster' : path.startsWith('/sick') ? 'absence-log' : path.startsWith('/leave-plan') ? 'leave-plan' : path.startsWith('/ph') ? 'ph-ledger' : path.startsWith('/timesheet') ? 'timesheet' : path.startsWith('/onboarding') ? 'onboarding' : path.startsWith('/appraisals') ? 'appraisals' : path.startsWith('/analytics') ? 'insights' : path.startsWith('/setup') ? 'setup' : path.startsWith('/auto-schedule') ? 'auto-schedule' : path.startsWith('/schedule') ? 'schedule' : 'my-shifts';
  const visualPrefs = useQuery({ ...visualLayoutQuery(visualScreen), enabled: me.isAdmin });
  const meView = useRouterState({ select: s => String((s.location.search as Record<string, unknown>)?.view ?? 'month') });
  // The schedule opens locked; say so in the chrome rather than only beside the date bar.
  const reviewParam = useRouterState({ select: s => String((s.location.search as Record<string, unknown>)?.review ?? '') });
  const rosterLocked = path.startsWith('/schedule') && reviewParam !== 'false';
  const navigate = useNavigate();
  // The admin redirect lives here now, not in beforeLoad, so it costs nothing until the answer is in.
  useEffect(() => {
    if (!me.isAdmin && path !== '/' && !path.startsWith('/me')) void navigate({ to: '/me' });
  }, [me.isAdmin, path, navigate]);
  const { dark, toggle: toggleTheme } = useTheme();
  const online = useOnline();
  const { collapsed, toggle: toggleCollapsed } = useCollapsed();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [path]);

  const currentItem = ALL_ITEMS.find(item => path.startsWith(item.to));
  const CurrentIcon = currentItem?.icon ?? LayoutGrid;
  const mobileQuickTabs: { to: string; label: string; icon: typeof LayoutGrid; view?: string }[] = me.isAdmin
    ? [
        { to: '/daily', label: 'Today', icon: Sun },
        // The schedule is where a manager spends the day; it used to live behind the More sheet.
        { to: '/schedule', label: 'Schedule', icon: LayoutGrid },
        // Absence logging is a 7am job: a call-out has to be recorded before the shift is covered.
        { to: '/sick', label: 'Absence Log', icon: HeartPulse },
        { to: '/me', label: 'My Shifts', icon: Smartphone },
      ]
    : [
        // Staff live in these three; with the in-page control gone the bar carries them.
        { to: '/me', label: 'My Shifts', icon: Smartphone, view: 'month' },
        { to: '/me', label: 'Requests', icon: CalendarDays, view: 'requests' },
        { to: '/me', label: 'Records', icon: HeartPulse, view: 'records' },
        { to: '/me', label: 'Reviews', icon: ClipboardCheck, view: 'reviews' },
      ];

  const renderNavLinks = (isCollapsed: boolean, onSelect?: () => void) => (
    <div className="space-y-3.5">
      {me.isAdmin &&
        ADMIN_GROUPS.map(group => (
          <div key={group.label}>
            {!isCollapsed && (
              <div className="px-2.5 pb-1 text-xs font-semibold uppercase tracking-widest text-white/60">{group.label}</div>
            )}
            <div className="space-y-0.5">
              {group.items.map(item => {
                const active = path.startsWith(item.to);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={onSelect}
                    aria-current={active ? 'page' : undefined}
                    title={isCollapsed ? item.label : undefined}
                    className={cn(
                      'group relative flex h-9 items-center rounded-full text-xs font-normal tracking-[-0.014em] transition-colors',
                      isCollapsed ? 'justify-center px-0' : 'gap-2.5 px-3',
                      active
                        ? 'bg-white/[0.12] font-semibold text-white'
                        : 'text-white/75 hover:bg-white/[0.07] hover:text-white',
                    )}
                  >
                    <Icon
                      className={cn(
                        'h-4 w-4 shrink-0 transition-colors',
                        active ? 'text-sidebar-primary' : 'text-white/60 group-hover:text-white',
                      )}
                    />
                    {isCollapsed ? (
                      <span className="sr-only">{item.label}</span>
                    ) : (
                      <span className="truncate">{item.label}</span>
                    )}
                    {!isCollapsed && active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-sidebar-primary" />}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}

      <div>
        {me.isAdmin && !isCollapsed && (
          <div className="px-2.5 pb-1 text-xs font-semibold uppercase tracking-widest text-white/60">Self-Service</div>
        )}
        {(me.isAdmin
          ? [{ label: 'My Shifts', icon: Smartphone, view: 'month' as const }]
          : [
              { label: 'My Shifts', icon: Smartphone, view: 'month' as const },
              { label: 'Requests', icon: CalendarDays, view: 'requests' as const },
              { label: 'Records', icon: HeartPulse, view: 'records' as const },
              { label: 'Reviews', icon: ClipboardCheck, view: 'reviews' as const },
            ]
        ).map(item => {
          const Icon = item.icon;
          // Managers keep one entry; staff get the three views, so their menu is not a single line.
          const activeSelf = path.startsWith('/me') && (me.isAdmin || meView === item.view);
          return (
            <Link
              key={item.label}
              to="/me"
              search={{ view: item.view }}
              onClick={onSelect}
              aria-current={activeSelf ? 'page' : undefined}
              title={isCollapsed ? item.label : undefined}
              className={cn(
                'group relative flex h-9 items-center rounded-full text-xs font-normal tracking-[-0.014em] transition-colors',
                isCollapsed ? 'justify-center px-0' : 'gap-2.5 px-3',
                activeSelf
                  ? 'bg-white/[0.12] font-semibold text-white'
                  : 'text-white/75 hover:bg-white/[0.07] hover:text-white',
              )}
            >
              <Icon
                className={cn(
                  'h-4 w-4 shrink-0 transition-colors',
                  activeSelf ? 'text-sidebar-primary' : 'text-white/60 group-hover:text-white',
                )}
              />
              {isCollapsed ? <span className="sr-only">{item.label}</span> : <span className="truncate">{item.label}</span>}
              {!isCollapsed && activeSelf && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-sidebar-primary" />}
            </Link>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col bg-background lg:flex-row">
      {/* Mobile / Tablet bar (< lg): one row, 56px - the same height as the tab bar below it. */}
      <header className="sticky top-0 z-40 print:hidden lg:hidden">
        <div className="flex h-14 items-center gap-2 border-b border-white/10 bg-[hsl(var(--chrome))] px-2 text-white">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation menu"
            className="-ml-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sidebar-primary hover:bg-white/10 active:bg-white/15"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/10">
              <CurrentIcon className="h-[15px] w-[15px] text-sidebar-primary" />
            </span>
            <span className="truncate text-[15px] font-semibold tracking-[-0.014em] text-white">
              {currentItem?.label ?? 'FOH Roster'}
            </span>
            {rosterLocked && <Lock className="h-3.5 w-3.5 shrink-0 text-white/60" aria-label="Roster locked" />}
          </div>

          {/* Pages can borrow this slot for one header-level action on a phone. */}
          <div id="foh-header-slot" className="flex shrink-0 items-center gap-1" />
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sidebar-primary hover:bg-white/10"
          >
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Mobile Slide-Over Navigation Drawer */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent
          side="left"
          className="flex w-[268px] flex-col border-r border-white/10 bg-[hsl(var(--chrome))] p-0 text-white"
        >
          <SheetHeader className="border-b border-white/10 px-4 py-3 text-left">
            <SheetTitle className="flex items-center gap-2.5 text-white">
              <img src="https://images.fillout.com/orgid-954432/flowpublicid-account/widgetid-branding-kit-logo/jWQ1vbxgb5tbuYdmrKCZJ2/logo-icon.png" alt="One Life" className="h-11 w-11 rounded-lg bg-white object-contain p-1 sm:h-9 sm:w-9" />
              <div className="leading-tight">
                <div className="text-xs font-semibold tracking-[-0.016em] text-white">{VENUE_NAME}</div>
                <div className="text-xs font-normal uppercase tracking-widest text-white/60">FOH Roster</div>
              </div>
            </SheetTitle>
          </SheetHeader>

          <nav className="no-scrollbar flex-1 overflow-y-auto px-2.5 py-3">
            {renderNavLinks(false, () => setMobileOpen(false))}
          </nav>

          <div className="border-t border-white/10 px-4 py-3">
            <div className="truncate text-xs text-white/70">{me.email}</div>
            <SignOutButton className="mt-1.5 flex h-9 w-full items-center gap-2 rounded-full bg-white/10 px-3.5 text-xs font-semibold text-sidebar-primary hover:bg-white/15" />
            <div className="mt-2 text-[10px] uppercase tracking-widest text-white/35">Build {BUILD}</div>
          </div>
        </SheetContent>
      </Sheet>

      {/* Desktop Left Sidebar (>= lg) with invisible scrollbar */}
      <aside
        className={cn(
          'hidden shrink-0 flex-col border-r border-white/10 bg-[hsl(var(--chrome))] text-white transition-[width] duration-200 print:hidden lg:sticky lg:top-0 lg:flex lg:h-screen',
          collapsed ? 'lg:w-[64px]' : 'lg:w-56',
        )}
      >
        <div
          className={cn(
            'flex items-center border-b border-white/10 py-3',
            collapsed ? 'flex-col gap-1.5 px-2' : 'justify-between px-4',
          )}
        >
          <Link
            to={me.isAdmin ? '/schedule' : '/me'}
            className="flex items-center gap-2.5 overflow-hidden"
            title={VENUE_NAME}
          >
            <img src="https://images.fillout.com/orgid-954432/flowpublicid-account/widgetid-branding-kit-logo/jWQ1vbxgb5tbuYdmrKCZJ2/logo-icon.png" alt="One Life" className="h-11 w-11 shrink-0 rounded-lg bg-white object-contain p-1 sm:h-9 sm:w-9" />
            {!collapsed && (
              <div className="min-w-0 leading-tight">
                <div className="truncate text-xs font-semibold tracking-[-0.016em] text-white">{VENUE_NAME}</div>
                <div className="text-xs font-normal uppercase tracking-widest text-white/60">FOH Roster</div>
              </div>
            )}
          </Link>

          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/65 hover:bg-white/10 hover:text-white"
          >
            {collapsed ? <PanelLeftOpen className="h-3.5 w-3.5" /> : <PanelLeftClose className="h-3.5 w-3.5" />}
          </button>
        </div>

        <nav className="no-scrollbar flex-1 overflow-y-auto px-2.5 py-3">{renderNavLinks(collapsed)}</nav>

        <div className={cn('border-t border-white/10 py-3', collapsed ? 'px-2 text-center' : 'px-4')}>
          {!collapsed && (
            <div className="mb-1.5 flex items-center gap-2">
              <div className="grid h-11 sm:h-9 w-11 sm:w-9 shrink-0 place-items-center rounded-full bg-white/12 text-xs font-semibold uppercase text-white">
                {(me.email?.[0] ?? 'U').toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold text-white">{me.email}</div>
                <div className="text-xs text-white/55">{me.isAdmin ? 'Manager Admin' : 'FOH Staff'}</div>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={toggleTheme}
            title={dark ? 'Switch to light theme' : 'Switch to dark theme'}
            aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
            className={cn(
              'flex h-9 w-full items-center rounded-full text-xs font-semibold text-white/75 transition-colors hover:bg-white/10 hover:text-white',
              collapsed ? 'justify-center px-0' : 'gap-2 px-2.5',
            )}
          >
            {dark ? <Sun className="h-3.5 w-3.5 shrink-0" /> : <Moon className="h-3.5 w-3.5 shrink-0" />}
            {!collapsed && <span>{dark ? 'Light theme' : 'Dark theme'}</span>}
          </button>
          <SignOutButton
            className={cn(
              'mt-0.5 flex h-9 w-full items-center rounded-full text-xs font-semibold text-sidebar-primary transition-colors hover:bg-white/10',
              collapsed ? 'justify-center px-0' : 'gap-2 px-2.5',
            )}
          />
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="min-w-0 flex-1 px-3.5 pb-28 pt-4 sm:px-5 md:p-6 lg:pb-8 print:p-0" style={{ maxWidth: visualPrefs.data?.settings.width === 'compact' ? '56rem' : visualPrefs.data?.settings.width === 'standard' ? '80rem' : undefined, marginInline: visualPrefs.data?.settings.width !== 'wide' ? 'auto' : undefined, '--primary': visualPrefs.data?.settings.primary ?? undefined } as React.CSSProperties}>
        {!online && (
          <div
            role="status"
            className="mb-3 rounded-lg border border-warning-border bg-warning-subtle px-3 py-2 text-xs text-warning print:hidden"
          >
            You're offline - showing the last loaded roster.
          </div>
        )}
        <Outlet />
      </main>

      {/* Mobile Bottom Tab Bar (< lg) - always present, so the pb-28 above is always used. */}
      <nav
        aria-label="Quick navigation"
        className="pb-safe fixed inset-x-0 bottom-0 z-40 flex h-14 items-center justify-around border-t border-border bg-background px-1.5 print:hidden lg:hidden"
      >
        {mobileQuickTabs.map(tab => {
          const active = path.startsWith(tab.to) && (!tab.view || meView === tab.view);
          const Icon = tab.icon;
          return (
            <Link
              key={tab.label}
              to={tab.to}
              search={(tab.view ? { view: tab.view } : {}) as never}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex min-h-[44px] flex-1 basis-0 flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1 text-[11px] leading-none transition-colors',
                // Colour alone is not a signal: the current tab carries a pill as well as the accent.
                active
                  ? 'bg-primary/10 font-semibold text-primary'
                  : 'font-normal text-muted-foreground hover:text-foreground',
              )}
            >
              <Icon className={cn('h-4 w-4', active && 'text-primary')} />
              <span className="max-w-full truncate">{tab.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="More navigation"
          className="flex min-h-[44px] flex-1 basis-0 flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1 text-[11px] font-normal leading-none text-muted-foreground hover:text-foreground"
        >
          <Menu className="h-4 w-4" />
          <span>More</span>
        </button>
      </nav>
    </div>
  );
}
