import { useEffect, useRef, useState } from 'react';
import {
  Maximize2,
  Minus,
  Plus,
  RotateCw,
  Smartphone,
  Tablet,
  Monitor,
  MessageSquare,
} from 'lucide-react';
import { cn } from '@project/components/lib/utils';
import {
  NAV_IDS,
  editableElements,
  type VisualLayout,
  type VisualScreen,
  type VisualSettings,
} from '../lib/visual-design';
import type {
  PageContent,
  ElementSelection,
  ElementKind,
  ElementContent,
} from '../lib/page-content';
import {
  DEFAULT_GLOBAL_SETTINGS,
  type GlobalSettings,
} from '../lib/global-settings';
import type { DesignComment } from '../lib/design-extras';
const APP_ORIGIN = 'https://emg2lpskct.zite.so';
export const SCREEN_ROUTES: Record<VisualScreen, string> = {
  'day-board': '/daily',
  schedule: '/schedule',
  'weekly-roster': '/weekly',
  'auto-schedule': '/auto-schedule',
  'absence-log': '/sick',
  'leave-plan': '/leave-plan',
  'ph-ledger': '/ph',
  timesheet: '/timesheet',
  onboarding: '/onboarding',
  appraisals: '/appraisals',
  insights: '/analytics',
  setup: '/setup',
  'my-shifts': '/me',
  navigation: '/schedule',
};
const DEVICES = { phone: 375, tablet: 768, desktop: 1280 } as const;
const WIDTH: Record<VisualSettings['width'], number> = {
  compact: 896,
  standard: 1280,
  wide: 1280,
};
export type Rect = { x: number; y: number; width: number; height: number };
export type Selection = {
  screen: VisualScreen;
  id: string;
  kind: 'element' | 'navigation' | 'inner';
  label?: string;
  tag?: string;
  selection?: ElementSelection;
  rect?: Rect;
  additive?: boolean;
};
/** Every rendered element reported by the live app, including uninstrumented DOM nodes. */
export type CanvasLayer = {
  screen: string;
  id: string;
  blockId: string;
  kind: ElementKind;
  label: string;
  tag: string;
  defaults: ElementContent;
  canAdd: boolean;
  parentId: string | null;
  rect: Rect;
};
type Props = {
  screen: VisualScreen;
  layout: VisualLayout;
  selected: string;
  selectedIds: string[];
  onLayers: (screen: string, layers: CanvasLayer[], reset: boolean) => void;
  onBounds: (rect: Rect | null) => void;
  pageContent: PageContent;
  globalSettings: GlobalSettings;
  dirty: boolean;
  title: string;
  editMode: boolean;
  onEditMode: (v: boolean) => void;
  onSelect: (s: Selection) => void;
  bounds: Rect | null;
  comments: DesignComment[];
  commentMode: boolean;
  onCommentMode: (v: boolean) => void;
  onAddPin: (x: number, y: number) => void;
  onSelectComment: (id: string) => void;
};
export function LiveCanvas(p: Props) {
  const [device, setDevice] = useState<keyof typeof DEVICES>('phone');
  const [status, setStatus] = useState<'connecting' | 'ready' | 'waiting'>(
    'connecting',
  );
  const [revision, setRevision] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [session] = useState(() => crypto.randomUUID());
  const frame = useRef<HTMLIFrameElement>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(
    null,
  );
  const lastPage = useRef<VisualScreen>('day-board');
  if (p.screen !== 'navigation') lastPage.current = p.screen;
  const previewScreen = p.screen === 'navigation' ? lastPage.current : p.screen;
  const src =
    APP_ORIGIN +
    SCREEN_ROUTES[previewScreen] +
    '?visualBuilderCanvas=1&canvasRevision=' +
    revision;
  const current = useRef(p);
  current.current = p;
  const sendDraft = () => {
    const v = current.current;
    frame.current?.contentWindow?.postMessage(
      {
        type: 'foh-canvas-draft',
        session,
        screen: v.screen,
        layout: v.layout,
        selected: v.selected,
        selectedIds: v.selectedIds,
        editMode: v.editMode,
        pageContent: v.pageContent,
        globalSettings: v.globalSettings,
      },
      APP_ORIGIN,
    );
  };
  const hello = () =>
    frame.current?.contentWindow?.postMessage(
      { type: 'foh-canvas-hello', session },
      APP_ORIGIN,
    );
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (
        event.source !== frame.current?.contentWindow ||
        event.origin !== APP_ORIGIN
      )
        return;
      const m = event.data;
      if (!m || m.session !== session) return;
      if (m.type === 'foh-canvas-ready') {
        setStatus('ready');
        sendDraft();
      } else if (
        m.type === 'foh-canvas-layers' &&
        typeof m.screen === 'string' &&
        Array.isArray(m.layers)
      ) {
        current.current.onLayers(
          m.screen,
          m.layers.filter(
            (l: CanvasLayer) =>
              l && typeof l.id === 'string' && typeof l.blockId === 'string',
          ),
          m.reset === true,
        );
      } else if (m.type === 'foh-canvas-bounds') {
        const r = m.rect;
        current.current.onBounds(
          r &&
            ['x', 'y', 'width', 'height'].every(
              (k) => typeof r[k] === 'number',
            )
            ? r
            : null,
        );
      } else if (m.type === 'foh-canvas-select') {
        const rect =
          m.rect &&
          ['x', 'y', 'width', 'height'].every(
            (k) => typeof m.rect[k] === 'number',
          )
            ? m.rect
            : undefined;
        if (
          m.kind === 'navigation' &&
          (NAV_IDS as readonly string[]).includes(m.id)
        )
          current.current.onSelect({
            screen: 'navigation',
            id: m.id,
            kind: 'navigation',
            rect,
            additive: m.additive === true,
          });
        else if (
          m.kind === 'element' &&
          m.screen === previewScreen &&
          editableElements(previewScreen).includes(m.id)
        )
          current.current.onSelect({
            screen: previewScreen,
            id: m.id,
            kind: 'element',
            rect,
            additive: m.additive === true,
          });
        else if (
          m.kind === 'inner' &&
          m.screen === previewScreen &&
          m.selection &&
          typeof m.selection.id === 'string' &&
          Array.isArray(m.selection.parents)
        )
          current.current.onSelect({
            screen: previewScreen,
            id: m.selection.id,
            kind: 'inner',
            selection: m.selection,
            rect,
            additive: m.additive === true,
          });
      }
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [session, previewScreen]);
  useEffect(() => {
    setStatus('connecting');
    let attempts = 0;
    hello();
    const timer = window.setInterval(() => {
      hello();
      if (++attempts >= 20) {
        setStatus((v) => (v === 'ready' ? v : 'waiting'));
        window.clearInterval(timer);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [src]);
  useEffect(() => {
    if (status === 'ready') sendDraft();
  }, [
    p.screen,
    p.layout,
    p.selected,
    p.selectedIds,
    p.pageContent,
    p.globalSettings,
    p.editMode,
    status,
  ]);
  // Scrolling the canvas to a layer chosen in the tree keeps bounds in sync.
  useEffect(() => {
    if (status !== 'ready' || !p.selected) return;
    frame.current?.contentWindow?.postMessage(
      { type: 'foh-canvas-focus', session, id: p.selected },
      APP_ORIGIN,
    );
  }, [p.selected, status, session]);
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      )
        return;
      if (e.ctrlKey || e.metaKey) {
        if (e.key === '+' || e.key === '=') {
          e.preventDefault();
          setZoom((z) => Math.min(3, Math.round((z + 0.1) * 10) / 10));
        } else if (e.key === '-') {
          e.preventDefault();
          setZoom((z) => Math.max(0.25, Math.round((z - 0.1) * 10) / 10));
        } else if (e.key === '0') {
          e.preventDefault();
          setZoom(1);
          setPan({ x: 0, y: 0 });
        }
      }
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, []);
  const frameW = Math.min(DEVICES[device], WIDTH[p.layout.settings.width]),
    frameH = 760;
  const pin = (e: React.MouseEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    p.onAddPin(
      Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)),
      Math.min(1, Math.max(0, (e.clientY - box.top) / box.height)),
    );
  };
  return (
    <section className="order-1 min-w-0 rounded-2xl border bg-[#e9edf2] p-3 md:p-5 xl:order-2">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-sm font-semibold">Live app canvas</div>
          <div className="text-[11px] text-slate-500">D3 FOH / {p.title}</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            role="status"
            className={cn(
              'rounded-full border px-2 py-1 text-[10px] font-semibold',
              status === 'ready'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-amber-200 bg-amber-50 text-amber-700',
            )}
          >
            {status === 'ready'
              ? '● Live canvas connected'
              : status === 'waiting'
                ? 'Waiting for app sign-in'
                : 'Connecting to app…'}
          </span>
          <div className="flex rounded-full border bg-white p-1">
            {([true, false] as const).map((v) => (
              <button
                key={String(v)}
                onClick={() => p.onEditMode(v)}
                aria-pressed={p.editMode === v}
                className={cn(
                  'rounded-full px-3 py-1.5 text-xs',
                  p.editMode === v
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600',
                )}
              >
                {v ? 'Edit' : 'Browse'}
              </button>
            ))}
          </div>
          <div className="flex rounded-full border bg-white p-1">
            {(Object.keys(DEVICES) as (keyof typeof DEVICES)[]).map((d) => {
              const Icon =
                d === 'phone' ? Smartphone : d === 'tablet' ? Tablet : Monitor;
              return (
                <button
                  key={d}
                  onClick={() => setDevice(d)}
                  title={d}
                  aria-label={d + ' viewport'}
                  aria-pressed={device === d}
                  className={cn(
                    'grid h-8 w-9 place-items-center rounded-full',
                    device === d ? 'bg-slate-950 text-white' : 'text-slate-500',
                  )}
                >
                  <Icon className="h-4 w-4" />
                </button>
              );
            })}
          </div>
          <button
            onClick={() => p.onCommentMode(!p.commentMode)}
            aria-pressed={p.commentMode}
            title="Pin a comment"
            className={cn(
              'grid h-9 w-9 place-items-center rounded-full border bg-white',
              p.commentMode
                ? 'border-blue-500 bg-blue-50 text-blue-700'
                : 'text-slate-500',
            )}
          >
            <MessageSquare className="h-4 w-4" />
          </button>
          <div className="flex items-center gap-1 rounded-full border bg-white p-1">
            <button
              onClick={() =>
                setZoom((z) => Math.max(0.25, Math.round((z - 0.1) * 10) / 10))
              }
              aria-label="Zoom out"
              className="grid h-7 w-7 place-items-center rounded-full"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="w-11 text-center text-[11px] tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <button
              onClick={() =>
                setZoom((z) => Math.min(3, Math.round((z + 0.1) * 10) / 10))
              }
              aria-label="Zoom in"
              className="grid h-7 w-7 place-items-center rounded-full"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              title="Actual size (Ctrl+0)"
              className="grid h-7 w-7 place-items-center rounded-full text-[10px]"
            >
              1:1
            </button>
            <button
              onClick={() => {
                setZoom(0.6);
                setPan({ x: 0, y: 0 });
              }}
              title="Fit"
              className="grid h-7 w-7 place-items-center rounded-full"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
          <button
            aria-label="Refresh live canvas"
            onClick={() => setRevision((x) => x + 1)}
            className="rounded-full border bg-white p-2"
          >
            <RotateCw className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div
        className="canvas-viewport overflow-auto rounded-xl border border-slate-300 bg-[#dce2e8] p-3 md:p-5"
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) {
            drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
          }
        }}
        onPointerMove={(e) => {
          if (drag.current)
            setPan({
              x: drag.current.px + e.clientX - drag.current.x,
              y: drag.current.py + e.clientY - drag.current.y,
            });
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onPointerLeave={() => {
          drag.current = null;
        }}
      >
        <div
          style={{
            transform:
              'translate(' + pan.x + 'px,' + pan.y + 'px) scale(' + zoom + ')',
            transformOrigin: 'top left',
            width: frameW,
            height: frameH,
          }}
        >
          <div
            className="relative mx-auto overflow-hidden border border-slate-400 bg-white shadow-2xl"
            style={{
              width: frameW,
              height: frameH,
              borderRadius: device === 'phone' ? 28 : 12,
              background: p.globalSettings.pageBackground,
            }}
          >
            <iframe
              ref={frame}
              title="D3 FOH live canvas"
              src={src}
              onLoad={hello}
              referrerPolicy="strict-origin-when-cross-origin"
              className="block h-full w-full border-0 bg-white"
            />
            {p.bounds && p.editMode && (
              <div
                className="pointer-events-none absolute z-10 border-2 border-blue-500"
                style={{
                  left: p.bounds.x,
                  top: p.bounds.y,
                  width: p.bounds.width,
                  height: p.bounds.height,
                }}
              >
                {[
                  ['left:0;top:0', 'nw'],
                  ['left:50%;top:0', 'n'],
                  ['left:100%;top:0', 'ne'],
                  ['left:0;top:50%', 'w'],
                  ['left:100%;top:50%', 'e'],
                  ['left:0;top:100%', 'sw'],
                  ['left:50%;top:100%', 's'],
                  ['left:100%;top:100%', 'se'],
                ].map(([style, k]) => (
                  <i
                    key={k}
                    className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 border border-blue-600 bg-white"
                    style={{
                      left: style.split(';')[0].split(':')[1],
                      top: style.split(';')[1].split(':')[1],
                    }}
                  />
                ))}
                <span className="absolute left-0 top-0 -translate-y-full whitespace-nowrap rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  {Math.round(p.bounds.width)} × {Math.round(p.bounds.height)}
                </span>
              </div>
            )}
            {p.comments
              .filter((c) => c.screen === p.screen)
              .map((c) => (
                <button
                  key={c.id}
                  onClick={() => p.onSelectComment(c.id)}
                  title={c.body}
                  className={cn(
                    'absolute z-20 grid h-7 w-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white bg-amber-500 text-[11px] font-bold text-white shadow',
                    c.resolved && 'bg-slate-400',
                  )}
                  style={{ left: c.x * frameW, top: c.y * frameH }}
                >
                  {c.body.slice(0, 1).toUpperCase()}
                </button>
              ))}
            {p.commentMode && (
              <div
                onClick={pin}
                className="absolute inset-0 z-30 cursor-crosshair bg-blue-500/5"
              />
            )}
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap justify-between gap-2 text-[11px] text-slate-600">
        <span>
          {DEVICES[device]}px · {Math.round(zoom * 100)}% ·{' '}
          {p.commentMode
            ? 'Click to pin a comment'
            : p.editMode
              ? 'Click an element to edit its appearance'
              : 'Browse the app normally'}
        </span>
        <span>
          {p.dirty
            ? 'Unsaved design · visible only in this canvas'
            : 'Saved design'}
        </span>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        Changes appear as you edit. Content changes autosave. Save layout and
        navigation changes when ready.{' '}
        {status !== 'ready' && (
          <>
            Sign in inside the canvas, or{' '}
            <a
              href={APP_ORIGIN + SCREEN_ROUTES[previewScreen]}
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              open D3 FOH to sign in
            </a>{' '}
            and refresh the canvas.
          </>
        )}
      </p>
    </section>
  );
}
