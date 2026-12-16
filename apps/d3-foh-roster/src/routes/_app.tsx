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
import { DEFAULT_NAV, elementCss as makeElementCss, type NavId, type NavConfig } from '../lib/visual-design';
import { useVisualCanvas } from '../lib/use-visual-canvas';
import { VisualContentProvider } from '../components/visual-content';
import { getGlobalSettings,getPageContent } from '../lib/page-content.functions';
import { DEFAULT_GLOBAL_SETTINGS,type GlobalSettings } from '../lib/global-settings';
import type { PageContent } from '../lib/page-content';
const EMPTY_CONTENT:PageContent={};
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

type NavItem = { to: string; label: string; icon: typeof LayoutGrid; id?: NavId; view?: string };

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
const NAV_ID_BY_PATH: Record<string, NavId> = { '/daily':'day-board','/schedule':'schedule','/weekly':'weekly-roster','/auto-schedule':'auto-schedule','/sick':'absence-log','/leave-plan':'leave-plan','/ph':'ph-ledger','/timesheet':'timesheet','/onboarding':'onboarding','/appraisals':'appraisals','/analytics':'insights','/setup':'setup','/me':'my-shifts' };
const NAV_PATH_BY_ID = Object.fromEntries(Object.entries(NAV_ID_BY_PATH).map(([p,id])=>[id,p]));
const ICONS: Record<string, typeof LayoutGrid> = {LayoutGrid,CalendarDays,CalendarRange,Sun,Sparkles,HeartPulse,FileText,UserPlus,ClipboardCheck,Activity,Settings,Smartphone};
const DEFAULT_ICONS: Record<NavId,string> = {'day-board':'Sun',schedule:'LayoutGrid','weekly-roster':'CalendarRange','auto-schedule':'Sparkles','absence-log':'HeartPulse','leave-plan':'CalendarRange','ph-ledger':'CalendarDays',timesheet:'FileText',onboarding:'UserPlus',appraisals:'ClipboardCheck',insights:'Activity',setup:'Settings','my-shifts':'Smartphone'};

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
  const navPrefs = useQuery({ ...visualLayoutQuery('navigation'), enabled: me.isAdmin });
  const globalPrefs=useQuery({queryKey:['global-settings'],queryFn:()=>getGlobalSettings(),staleTime:30000});
  const pageContent=useQuery({queryKey:['page-content',visualScreen],queryFn:()=>getPageContent({data:{screen:visualScreen}}),staleTime:30000});
  const canvas = useVisualCanvas(visualScreen, typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('visualBuilderCanvas') === '1');
  const effectiveVisual = canvas.page ?? visualPrefs.data;
  const effectiveNav = canvas.navigation ?? navPrefs.data;
  const navConfig: NavConfig = effectiveNav?.navigation ?? DEFAULT_NAV;
  const navTitle = (id: NavId, fallback: string) => navConfig.labels[id] || fallback;
  const navOrder = (id: NavId) => navConfig.order.indexOf(id) < 0 ? 99 : navConfig.order.indexOf(id);
  const elementCss = makeElementCss(effectiveVisual) + canvas.css;
  const navCss = (effectiveNav?.configured ? '[data-foh-nav]{background-color:'+(navConfig.background??'transparent')+'}[data-foh-nav] a{border-radius:'+(navConfig.style==='plain'?'4px':'999px')+';min-height:'+(navConfig.density==='compact'?'32px':'40px')+';'+(navConfig.color?'color:'+navConfig.color+'!important;':'')+'}[data-foh-nav] a[aria-current=page]{box-shadow:inset 0 0 0 1px currentColor;}' : '');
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


  const configuredItems = ALL_ITEMS.map(item => { const id=NAV_ID_BY_PATH[item.to];return {...item,id,label:navTitle(id,item.label),icon:ICONS[navConfig.icons?.[id]??DEFAULT_ICONS[id]]??item.icon}; });
  const currentItem = configuredItems.find(item => path.startsWith(item.to));
  const CurrentIcon = currentItem?.icon ?? LayoutGrid;
  const mobileQuickTabs: (NavItem & {view?: 'month'|'requests'|'records'|'reviews'})[] = me.isAdmin
    ? navConfig.quick.filter(id=>!navConfig.hidden.includes(id)).flatMap(id=>{const item=configuredItems.find(x=>x.id===id);return item?[{...item,view:undefined}]:[];})
    : [
       {to:'/me',label:'My Shifts',icon:Smartphone,view:'month'},
       {to:'/me',label:'Requests',icon:CalendarDays,view:'requests'},
       {to:'/me',label:'Records',icon:HeartPulse,view:'records'},
       {to:'/me',label:'Reviews',icon:ClipboardCheck,view:'reviews'},
      ];

  const renderNavLinks = (isCollapsed: boolean, onSelect?: () => void) => {
    const groups = me.isAdmin
      ? effectiveNav?.configured
        ? [{label:'Navigation',items:configuredItems.filter(item=>!navConfig.hidden.includes(item.id)).sort((a,b)=>navOrder(a.id)-navOrder(b.id))}]
        : [...ADMIN_GROUPS,{label:'Self-Service',items:[ALL_ITEMS[ALL_ITEMS.length-1]]}]
      : [{label:'Self-Service',items:mobileQuickTabs}];
    return <div className="space-y-3.5">{groups.map(group=><div key={group.label}>
      {!isCollapsed&&<div className="px-2.5 pb-1 text-xs font-semibold uppercase tracking-widest text-white/60">{group.label}</div>}
      <div className="space-y-0.5">{group.items.map(item=>{
        const active=path.startsWith(item.to)&&(!item.view||meView===item.view);
        const Icon=item.icon;
        return <Link key={item.to+('view' in item?item.view??'':'')} to={item.to} search={(item.view?{view:item.view}:{}) as never} onClick={onSelect}
          aria-current={active?'page':undefined} data-foh-nav-id={item.id} title={isCollapsed?item.label:undefined}
          className={cn('group relative flex h-9 items-center rounded-full text-xs font-normal transition-colors',isCollapsed?'justify-center px-0':'gap-2.5 px-3',active?'bg-white/[0.12] font-semibold text-white':'text-white/75 hover:bg-white/[0.07] hover:text-white')}>
          <Icon className={cn('h-4 w-4 shrink-0',active?'text-sidebar-primary':'text-white/60')} style={{color:navConfig.color}}/>
          {isCollapsed?<span className="sr-only">{item.label}</span>:<span className="truncate">{item.label}</span>}
          {!isCollapsed&&active&&<span className="ml-auto h-1.5 w-1.5 rounded-full bg-sidebar-primary"/>}
        </Link>;
      })}</div>
    </div>)}</div>;
  };

  return (
    <div className="foh-design flex min-h-screen flex-col bg-background lg:flex-row" >
      <style>{navCss+elementCss}</style>

      {/* Mobile / Tablet bar (< lg): one row, 56px - the same height as the tab bar below it. */}
      <header className="sticky top-0 z-40 print:hidden lg:hidden">
        <div className="flex h-14 items-center gap-2 border-b border-white/10 bg-[hsl(var(--chrome))] px-2 text-white" style={{backgroundColor:navConfig.background,color:navConfig.color}}>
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
          style={{backgroundColor:navConfig.background,color:navConfig.color}}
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

          <nav data-foh-nav className="no-scrollbar flex-1 overflow-y-auto px-2.5 py-3">
            {renderNavLinks(false, () => setMobileOpen(false))}
          </nav>

          <div className="border-t border-white/10 px-4 py-3">
            <div className="truncate text-xs text-white/70">{me.email}</div>
            <SignOutButton className="mt-1.5 flex h-9 w-full items-center gap-2 rounded-full bg-white/10 px-3.5 text-xs font-semibold text-sidebar-primary hover:bg-white/15" />
            <div className="mt-2 text-[10px] uppercase tracking-widest text-white/55">Build {BUILD}</div>
          </div>
        </SheetContent>
      </Sheet>

      {/* Desktop Left Sidebar (>= lg) with invisible scrollbar */}
      <aside
        style={{backgroundColor:navConfig.background,color:navConfig.color}}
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

        <nav data-foh-nav className="no-scrollbar flex-1 overflow-y-auto px-2.5 py-3">{renderNavLinks(collapsed)}</nav>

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
      <main id="foh-page" className="min-w-0 w-full flex-1 px-3.5 pb-28 pt-4 sm:px-5 md:p-6 lg:pb-8 print:p-0" style={{ maxWidth: effectiveVisual?.settings.width === 'compact' ? '56rem' : effectiveVisual?.settings.width === 'standard' ? '80rem' : undefined, marginInline: effectiveVisual?.settings.width !== 'wide' ? 'auto' : undefined } as React.CSSProperties}>
        {!online && (
          <div
            role="status"
            aria-live="polite" className="mb-3 rounded-lg border border-warning-border bg-warning-subtle px-3 py-2 text-xs text-warning print:hidden"
          >
            You're offline - showing the last loaded roster.
          </div>
        )}
        <VisualContentProvider screen={visualScreen} saved={pageContent.data??EMPTY_CONTENT} savedGlobal={globalPrefs.data??DEFAULT_GLOBAL_SETTINGS}><Outlet /></VisualContentProvider>
      </main>

      {/* Mobile Bottom Tab Bar (< lg) - always present, so the pb-28 above is always used. */}
      <nav
        data-foh-nav
        aria-label="Quick navigation"
        className="pb-safe fixed inset-x-0 bottom-0 z-40 flex h-14 items-center justify-around border-t border-border bg-background px-1.5 print:hidden lg:hidden" style={{backgroundColor:navConfig.background,color:navConfig.color}}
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
              data-foh-nav-id={NAV_ID_BY_PATH[tab.to]}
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
