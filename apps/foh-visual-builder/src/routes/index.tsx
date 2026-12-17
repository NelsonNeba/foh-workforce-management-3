import { createFileRoute } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  LiveCanvas,
  type CanvasLayer,
  type Rect,
  type Selection,
} from '../components/live-canvas';
import { LayersPanel, type Layer } from '../components/layers-panel';
import { PropertiesPanel, type Tab } from '../components/properties-panel';
import { usePageContent, type Drafts } from '../lib/use-page-content';
import { useHistoryState } from '../lib/use-history';
import {
  DEFAULT_GLOBAL_SETTINGS,
  type GlobalSettings,
} from '../lib/global-settings';
import {
  getGlobalSettings,
  saveGlobalSettings,
} from '../lib/page-blocks.functions';
import { DEFAULT_EXTRAS, newId, type DesignExtras } from '../lib/design-extras';
import {
  getDesignExtras,
  saveDesignExtras,
} from '../lib/design-extras.functions';
import {
  getVisualLayout,
  saveVisualLayout,
  SCREEN_BLOCKS,
  NAV_IDS,
  DEFAULT_NAV,
  canReorder,
  DEFAULT_ELEMENT,
  editableElements,
  defaultLayout,
  type NavId,
  type NavConfig,
  type IconName,
  type VisualScreen,
  type VisualSettings,
  type ElementStyle,
  type VisualLayout,
} from '../lib/layout.functions';
import type {
  ElementSelection,
  ElementContent,
  PageContent,
} from '../lib/page-content';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ExternalLink,
  GripVertical,
  RotateCcw,
  Save,
  Search,
  Settings2,
  Undo2,
  Redo2,
} from 'lucide-react';
import { Button } from '@project/components/ui/button';
import { toast } from 'sonner';
import { cn } from '@project/components/lib/utils';
const TITLES: Record<VisualScreen, string> = {
  'day-board': 'Day Board',
  schedule: 'Schedule',
  'weekly-roster': 'Weekly Roster',
  'auto-schedule': 'Auto Schedule',
  'absence-log': 'Absence Log',
  'leave-plan': 'Leave Plan',
  'ph-ledger': 'PH & Lieu Ledger',
  timesheet: 'Timesheet',
  onboarding: 'Onboarding',
  appraisals: 'Appraisals',
  insights: 'Insights',
  setup: 'Setup',
  'my-shifts': 'My Shifts',
  navigation: 'Navigation',
};
const ROUTES: Record<VisualScreen, string> = {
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
const LABELS: Record<string, string> = {
  'page-title': 'Page heading',
  buttons: 'Buttons',
  cards: 'Cards',
  tables: 'Tables',
  approvals: 'Approvals inbox',
  stats: 'Staffing summary',
  coverage: 'Hourly coverage',
  filters: 'Filters',
  staff: 'Staff roster',
  legend: 'Roster rule key',
  toolbar: 'Roster filters',
  roster: 'Weekly roster grid',
  summary: 'Summary cards',
  year: 'Year to date',
  alerts: 'Warnings and alerts',
  episodes: 'Absence records',
  calendar: 'Leave calendar',
  guidance: 'Leave guidance',
  holidays: 'Public holiday calendar',
  balances: 'Staff balances',
  ledger: 'Lieu ledger',
  employee: 'Employee selector',
  timesheet: 'Timesheet details',
  totals: 'Hours and leave totals',
  checklist: 'Onboarding checklist',
  cycle: 'Review cycle controls',
  reviews: 'Reviews list',
  period: 'Reporting period',
  tabs: 'Report sections',
  metrics: 'Key metrics',
  charts: 'Charts and breakdowns',
  panel: 'Settings panel',
  issues: 'Schedule issues',
  draft: 'Draft roster',
  health: 'Coverage and rule checks',
  content: 'Page content',
  navigation: 'Primary navigation',
};
const NAV_LABEL: Record<NavId, string> = {
  'day-board': 'Day Board',
  schedule: 'Schedule',
  'weekly-roster': 'Weekly Roster',
  'auto-schedule': 'Auto Schedule',
  'absence-log': 'Absence Log',
  'leave-plan': 'Leave Plan',
  'ph-ledger': 'PH & Lieu Ledger',
  timesheet: 'Timesheet',
  onboarding: 'Onboarding',
  appraisals: 'Appraisals',
  insights: 'Insights',
  setup: 'Setup',
  'my-shifts': 'My Shifts',
};
const PRIMARY: Record<VisualSettings['accent'], string> = {
  blue: '203.8863 88.2845% 37%',
  teal: '173 78% 27%',
  violet: '263 70% 48%',
  amber: '32 85% 42%',
};
export const Route = createFileRoute('/')({
  head: () => ({ meta: [{ title: 'FOH Visual Builder' }] }),
  component: BuilderPage,
});
function moveItem<T>(items: T[], from: number, to: number) {
  if (to < 0 || to >= items.length || from === to) return items;
  const next = [...items];
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x);
  return next;
}
type DesignState = {
  draftByScreen: Partial<Record<VisualScreen, VisualLayout>>;
  globalDraft: GlobalSettings | null;
  extrasDraft: DesignExtras | null;
  contentDrafts: Drafts;
  selectedIds: string[];
  hierarchy: Record<string, string[]>;
  meta: Record<string, { label: string; kind: Layer['kind'] }>;
  locked: Record<string, boolean>;
  bounds: Rect | null;
};
const INITIAL: DesignState = {
  draftByScreen: {},
  globalDraft: null,
  extrasDraft: null,
  contentDrafts: {},
  selectedIds: ['approvals'],
  hierarchy: {},
  meta: {},
  locked: {},
  bounds: null,
};
const kinds: Record<string, Layer['kind']> = {
  section: 'section',
  card: 'card',
  heading: 'heading',
  text: 'text',
  button: 'button',
  image: 'image',
};
const CONTENT_KEYS: (keyof ElementContent)[] = [
  'text', 'href', 'target', 'src', 'alt', 'background', 'color', 'fontSize',
  'fontWeight', 'paddingTop', 'paddingBottom', 'borderRadius', 'height',
  'aspectRatio', 'align', 'visible', 'locked', 'width', 'paddingLeft',
  'paddingRight', 'marginTop', 'marginBottom', 'gap', 'opacity', 'borderColor',
  'borderWidth', 'lineHeight', 'letterSpacing', 'display', 'direction',
  'justify', 'itemsAlign', 'x', 'y', 'rotation', 'fill',
];
/** Rebuild the full ancestor chain from the flat inventory sent by the canvas. */
function selectionFromLayer(
  layer: CanvasLayer,
  all: CanvasLayer[],
): ElementSelection {
  const parents: Omit<ElementSelection, 'parents'>[] = [];
  const seen = new Set([layer.id]);
  let id = layer.parentId;
  while (id && !seen.has(id)) {
    seen.add(id);
    const parent = all.find((l) => l.id === id);
    if (!parent) break;
    parents.unshift({
      screen: parent.screen,
      id: parent.id,
      blockId: parent.blockId,
      kind: parent.kind,
      label: parent.label,
      tag: parent.tag,
      defaults: parent.defaults,
      canAdd: parent.canAdd,
    });
    id = parent.parentId;
  }
  return {
    screen: layer.screen,
    id: layer.id,
    blockId: layer.blockId,
    kind: layer.kind,
    label: layer.label,
    tag: layer.tag,
    defaults: layer.defaults,
    canAdd: layer.canAdd,
    parents,
  };
}
function addParents(
  hierarchy: Record<string, string[]>,
  parents: Omit<ElementSelection, 'parents'>[],
  id: string,
) {
  const next = { ...hierarchy };
  for (const parent of parents.slice(-6)) {
    const kids = next[parent.id] ?? [];
    if (!kids.includes(id)) next[parent.id] = [...kids, id].slice(-50);
  }
  return next;
}
function BuilderPage() {
  const qc = useQueryClient(),
    pendingSelection = useRef<string | null>(null);
  const [screen, setScreen] = useState<VisualScreen>('day-board');
  const [globalView, setGlobalView] = useState(false);
  const [screenFilter, setScreenFilter] = useState('');
  const [innerSelection, setInnerSelection] = useState<ElementSelection | null>(
    null,
  );
  const [inventory, setInventory] = useState<Record<string, CanvasLayer[]>>({});
  const [tab, setTab] = useState<Tab>('design');
  const [editMode, setEditMode] = useState(true);
  const [commentMode, setCommentMode] = useState(false);
  const [savedByScreen, setSavedByScreen] = useState<
    Partial<Record<VisualScreen, VisualLayout>>
  >({});
  const {
    state: design,
    set: setDesign,
    replace: replaceDesign,
    undo,
    redo,
    canUndo,
    canRedo,
  } = useHistoryState<DesignState>(INITIAL);
  const query = useQuery({
    queryKey: ['visual-layout', screen],
    queryFn: () => getVisualLayout({ data: { screen } }),
    refetchOnWindowFocus: false,
    staleTime: Infinity,
  });
  const globalQuery = useQuery({
    queryKey: ['global-settings'],
    queryFn: () => getGlobalSettings(),
    staleTime: 30000,
  });
  const extrasQuery = useQuery({
    queryKey: ['design-extras'],
    queryFn: () => getDesignExtras(),
    staleTime: 30000,
  });
  const contentEditor = usePageContent(screen, design.contentDrafts, (next) =>
    setDesign((d) => ({
      ...d,
      contentDrafts: typeof next === 'function' ? next(d.contentDrafts) : next,
    })),
  );
  const saved = savedByScreen[screen] ?? query.data ?? null;
  const layout =
    design.draftByScreen[screen] ?? query.data ?? defaultLayout(screen);
  const nav = layout.navigation ?? DEFAULT_NAV;
  const globalSettings =
    design.globalDraft ?? globalQuery.data ?? DEFAULT_GLOBAL_SETTINGS;
  const extras = design.extrasDraft ?? extrasQuery.data ?? DEFAULT_EXTRAS;
  const dirty = JSON.stringify(layout) !== JSON.stringify(saved ?? layout);
  const globalDirty =
    !!design.globalDraft &&
    JSON.stringify(design.globalDraft) !==
      JSON.stringify(globalQuery.data ?? DEFAULT_GLOBAL_SETTINGS);
  const extrasDirty =
    !!design.extrasDraft &&
    JSON.stringify(design.extrasDraft) !==
      JSON.stringify(extrasQuery.data ?? DEFAULT_EXTRAS);
  const selected = design.selectedIds[0] ?? 'page-title';
  const element = layout.elements[selected] ?? DEFAULT_ELEMENT;
  const currentInventory = inventory[screen] ?? [];
  const inventoryFor = (id: string) => currentInventory.find((l) => l.id === id);
  const contentOf = (id: string, blockId: string) =>
    contentEditor.content[blockId]?.elements[id];
  const saveLayout = useMutation({
    mutationFn: (input: { screen: VisualScreen; layout: VisualLayout }) =>
      saveVisualLayout({ data: input }),
    onSuccess: (_, input) => {
      setSavedByScreen((x) => ({ ...x, [input.screen]: input.layout }));
      qc.setQueryData(['visual-layout', input.screen], input.layout);
      toast.success(TITLES[input.screen] + ' design saved to D3 FOH');
    },
    onError: (e) => toast.error(e.message || 'Could not save design'),
  });
  const saveGlobal = useMutation({
    mutationFn: (v: GlobalSettings) => saveGlobalSettings({ data: v }),
    onSuccess: (_, v) => {
      replaceDesign((d) => ({ ...d, globalDraft: v }));
      qc.setQueryData(['global-settings'], v);
      toast.success('Global design settings saved');
    },
    onError: (e) => toast.error(e.message || 'Could not save global settings'),
  });
  const saveExtras = useMutation({
    mutationFn: (v: DesignExtras) => saveDesignExtras({ data: v }),
    onSuccess: (_, v) => {
      replaceDesign((d) => ({ ...d, extrasDraft: v }));
      qc.setQueryData(['design-extras'], v);
      toast.success('Styles and comments saved');
    },
    onError: (e) =>
      toast.error(e.message || 'Could not save styles and comments'),
  });
  const updateLayout = (fn: (x: VisualLayout) => VisualLayout) =>
    setDesign((d) => ({
      ...d,
      draftByScreen: {
        ...d.draftByScreen,
        [screen]: fn(
          d.draftByScreen[screen] ?? query.data ?? defaultLayout(screen),
        ),
      },
    }));
  const setSetting = <K extends keyof VisualSettings>(
    key: K,
    value: VisualSettings[K],
  ) =>
    updateLayout((x) => ({ ...x, settings: { ...x.settings, [key]: value } }));
  const setNav = (fn: (n: NavConfig) => NavConfig) =>
    updateLayout((x) => ({
      ...x,
      navigation: fn(x.navigation ?? DEFAULT_NAV),
    }));
  const setElementStyle = (patch: Partial<ElementStyle>) =>
    updateLayout((x) => ({
      ...x,
      elements: {
        ...x.elements,
        ...Object.fromEntries(
          design.selectedIds
            .filter((id) => editableElements(screen).includes(id))
            .map((id) => [
              id,
              { ...(x.elements[id] ?? DEFAULT_ELEMENT), ...patch },
            ]),
        ),
      },
    }));
  const reorder = (from: string, to: string) =>
    updateLayout((x) => ({
      ...x,
      blocks: moveItem(x.blocks, x.blocks.indexOf(from), x.blocks.indexOf(to)),
    }));
  const reorderNav = (id: NavId, to: number) =>
    setNav((n) => ({
      ...n,
      order: moveItem(n.order, n.order.indexOf(id), to),
    }));
  const navName = (id: NavId) => nav.labels[id] || NAV_LABEL[id];
  useEffect(() => {
    setSelectedFallback();
  }, [screen]);
  function setSelectedFallback() {
    const next =
      pendingSelection.current ??
      (screen === 'navigation'
        ? 'day-board'
        : (editableElements(screen)[0] ?? 'page-title'));
    pendingSelection.current = null;
    setInnerSelection(null);
    setDesign((d) => ({ ...d, selectedIds: [next], bounds: null }));
  }
  const handleSelect = (selection: Selection) => {
    if (selection.rect)
      setDesign((d) => ({ ...d, bounds: selection.rect ?? null }));
    const additive = selection.additive === true;
    const toggle = (ids: string[]) =>
      additive
        ? ids.includes(selection.id)
          ? ids.filter((x) => x !== selection.id)
          : [...ids, selection.id]
        : [selection.id];
    if (selection.kind === 'inner' && selection.selection) {
      const s = selection.selection;
      if (selection.screen !== screen) {
        pendingSelection.current = s.id;
        setScreen(selection.screen);
      }
      setInnerSelection(s);
      setDesign((d) => ({
        ...d,
        selectedIds: toggle(d.selectedIds),
        meta: {
          ...d.meta,
          [s.id]: { label: s.label, kind: kinds[s.kind] ?? 'text' },
        },
        hierarchy: addParents(d.hierarchy, s.parents, s.id),
      }));
      setTab('content');
      return;
    }
    setInnerSelection(null);
    if (selection.screen !== screen) {
      pendingSelection.current = selection.id;
      setScreen(selection.screen);
    } else setDesign((d) => ({ ...d, selectedIds: toggle(d.selectedIds) }));
  };
  const onLayers = (layerScreen: string, layers: CanvasLayer[], reset: boolean) =>
    setInventory((prev) => {
      const base = reset ? [] : (prev[layerScreen] ?? []);
      const seen = new Set(base.map((l) => l.id));
      return {
        ...prev,
        [layerScreen]: [...base, ...layers.filter((l) => !seen.has(l.id))],
      };
    });
  const setContentFlags = (id: string, patch: ElementContent) => {
    const layer = inventoryFor(id);
    if (!layer) return;
    contentEditor.update(layer.blockId, (b) => ({
      ...b,
      elements: { ...b.elements, [id]: { ...b.elements[id], ...patch } },
    }));
  };
  const isLocked = (id: string) =>
    !!contentOf(id, inventoryFor(id)?.blockId ?? '')?.locked || !!design.locked[id];
  const setLock = (id: string, value: boolean) => {
    setContentFlags(id, { locked: value });
    setDesign((d) => ({ ...d, locked: { ...d.locked, [id]: value } }));
  };
  const toggleLock = (id: string) => setLock(id, !isLocked(id));
  const isVisible = (id: string) => {
    if (screen === 'navigation') return !nav.hidden.includes(id as NavId);
    const layer = inventoryFor(id);
    if (layer) return contentOf(id, layer.blockId)?.visible !== false;
    return layout.elements[id]?.visible !== false;
  };
  const setVisible = (id: string, value: boolean) => {
    const layer = inventoryFor(id);
    if (layer) {
      setContentFlags(id, { visible: value });
      return;
    }
    if (screen === 'navigation')
      setNav((n) => ({
        ...n,
        hidden: value
          ? n.hidden.filter((x) => x !== (id as NavId))
          : [...new Set([...n.hidden, id as NavId])],
      }));
    else
      updateLayout((x) => ({
        ...x,
        elements: {
          ...x.elements,
          [id]: { ...(x.elements[id] ?? DEFAULT_ELEMENT), visible: value },
        },
      }));
  };
  const toggleVisible = (id: string) => setVisible(id, !isVisible(id));
  const applyStyle = (
    patch: Partial<ElementStyle> & Partial<ElementContent>,
  ) => {
    if (!innerSelection) {
      setElementStyle(patch);
      return;
    }
    const normalized: Record<string, unknown> = { ...patch };
    if (typeof normalized.padding === 'number')
      normalized.paddingTop = normalized.paddingBottom =
        normalized.paddingLeft = normalized.paddingRight = normalized.padding;
    if (normalized.size !== undefined)
      normalized.fontSize =
        normalized.size === 'compact' ? 12 : normalized.size === 'large' ? 18 : 14;
    if (normalized.corners !== undefined)
      normalized.borderRadius =
        normalized.corners === 'square' ? 0 : normalized.corners === 'pill' ? 24 : 12;
    const clean: Record<string, unknown> = {};
    for (const key of CONTENT_KEYS)
      if (normalized[key] !== undefined) clean[key] = normalized[key];
    contentEditor.update(innerSelection.blockId, (b) => ({
      ...b,
      elements: {
        ...b.elements,
        [innerSelection.id]: {
          ...b.elements[innerSelection.id],
          ...clean,
        },
      },
    }));
  };
  const onLayerSelect = (id: string, e: React.MouseEvent) => {
    const additive = e.metaKey || e.ctrlKey || e.shiftKey;
    const toggle = (ids: string[]) =>
      additive
        ? ids.includes(id)
          ? ids.filter((x) => x !== id)
          : [...ids, id]
        : [id];
    const layer = inventoryFor(id);
    if (layer) {
      const selection = selectionFromLayer(layer, currentInventory);
      setInnerSelection(selection);
      setDesign((d) => ({
        ...d,
        selectedIds: toggle(d.selectedIds),
        bounds: layer.rect ?? null,
        meta: {
          ...d.meta,
          [id]: { label: layer.label, kind: kinds[layer.kind] ?? 'text' },
        },
        hierarchy: addParents(d.hierarchy, selection.parents, id),
      }));
      return;
    }
    setInnerSelection(null);
    setDesign((d) => ({
      ...d,
      selectedIds: toggle(d.selectedIds),
      bounds: null,
    }));
  };
  const topIds =
    screen === 'navigation'
      ? [...nav.order]
      : [
          ...new Set([
            ...layout.blocks.filter((id) =>
              editableElements(screen).includes(id),
            ),
            ...editableElements(screen),
          ]),
        ];
  const layers = useMemo(() => {
    const inventoryLayers = inventory[screen] ?? [];
    if (screen !== 'navigation' && inventoryLayers.length) {
      const byParent = new Map<string | null, CanvasLayer[]>();
      for (const layer of inventoryLayers) {
        const key = layer.parentId;
        byParent.set(key, [...(byParent.get(key) ?? []), layer]);
      }
      const buildLayer = (layer: CanvasLayer, seen: Set<string>): Layer => ({
        id: layer.id,
        label: layer.label || layer.tag || layer.id,
        kind: kinds[layer.kind] ?? 'text',
        children: (byParent.get(layer.id) ?? [])
          .filter((child) => !seen.has(child.id))
          .map((child) => buildLayer(child, new Set([...seen, child.id]))),
      });
      return (byParent.get(null) ?? []).map((layer) =>
        buildLayer(layer, new Set([layer.id])),
      );
    }
    const build = (id: string, seen: Set<string>): Layer => {
      const children = (design.hierarchy[id] ?? [])
        .filter((k) => !seen.has(k))
        .map((k) => build(k, new Set([...seen, k])));
      const meta = design.meta[id];
      return {
        id,
        label:
          meta?.label ??
          (screen === 'navigation' ? navName(id as NavId) : (LABELS[id] ?? id)),
        kind: meta?.kind ?? (screen === 'navigation' ? 'nav' : 'block'),
        children,
      };
    };
    const seen = new Set(topIds);
    const out = topIds.map((id) => build(id, new Set([id])));
    for (const kids of Object.values(design.hierarchy))
      for (const kid of kids)
        if (!seen.has(kid)) {
          seen.add(kid);
          const meta = design.meta[kid];
          out.push({
            id: kid,
            label: meta?.label ?? kid,
            kind: meta?.kind ?? 'text',
            children: [],
          });
        }
    return out;
  }, [screen, topIds.join('|'), design.hierarchy, design.meta, nav.labels, inventory[screen]]);
  const onExtras = (fn: (e: DesignExtras) => DesignExtras) =>
    setDesign((d) => ({
      ...d,
      extrasDraft: fn(d.extrasDraft ?? extrasQuery.data ?? DEFAULT_EXTRAS),
    }));
  const onGlobal = (key: keyof GlobalSettings, value: never) =>
    setDesign((d) => ({
      ...d,
      globalDraft: {
        ...(d.globalDraft ?? globalQuery.data ?? DEFAULT_GLOBAL_SETTINGS),
        [key]: value,
      },
    }));
  const onAddPin = (x: number, y: number) => {
    const body = window.prompt('Comment for this spot');
    if (!body?.trim()) return;
    onExtras((e) => ({
      ...e,
      comments: [
        ...e.comments,
        {
          id: newId(),
          screen,
          elementId: selected,
          x,
          y,
          body: body.trim(),
          author: 'Designer',
          createdAt: new Date().toISOString(),
          resolved: false,
        },
      ],
    }));
    setCommentMode(false);
    setTab('comments');
  };
  const onSelectComment = (id: string) => {
    setTab('comments');
    const node = document.getElementById('comment-' + id);
    node?.scrollIntoView({ block: 'nearest' });
  };
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (
        t &&
        (t.tagName === 'INPUT' ||
          t.tagName === 'TEXTAREA' ||
          t.isContentEditable)
      )
        return;
      const mod = e.metaKey || e.ctrlKey,
        k = e.key.toLowerCase();
      if (mod && k === 'z') {
        e.preventDefault();
        e.shiftKey ? redo() : undo();
      } else if (mod && k === 'y') {
        e.preventDefault();
        redo();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (!globalView) toggleVisible(selected);
      } else if (e.key === 'Escape') {
        setInnerSelection(null);
        setCommentMode(false);
      } else if (k === 'v' && !mod) setEditMode(true);
      else if (k === 'b' && !mod) setEditMode(false);
      else if (k === 'c' && !mod) setCommentMode((v) => !v);
      else if (mod && k === 'd') {
        e.preventDefault();
        if (innerSelection) {
          const id = innerSelection.id + '-copy';
          toast('Duplicate as a component in the Styles tab');
          setTab('styles');
        }
      }
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [undo, redo, globalView, innerSelection, screen, design.selectedIds]);
  const reset = () => {
    setDesign((d) => ({
      ...d,
      draftByScreen: {
        ...d.draftByScreen,
        [screen]: {
          version: 3,
          blocks: [...SCREEN_BLOCKS[screen]],
          settings: { width: 'standard' as const, accent: 'blue' as const },
          elements: {},
          ...(screen === 'navigation'
            ? { navigation: structuredClone(DEFAULT_NAV) }
            : {}),
        },
      },
    }));
    toast.success('Unsaved changes reset');
  };
  const liveUrl = 'https://emg2lpskct.zite.so' + ROUTES[screen];
  const orderText = topIds
    .map(
      (id, i) =>
        i +
        1 +
        '. ' +
        (screen === 'navigation' ? navName(id as NavId) : (LABELS[id] ?? id)),
    )
    .join(' · ');
  const canSave = globalView
    ? globalDirty && !globalMutationPending()
    : dirty && !saveLayout.isPending && !query.isLoading && !query.isError;
  function globalMutationPending() {
    return saveGlobal.isPending;
  }
  const doSave = () => {
    if (globalView) saveGlobal.mutate(globalSettings);
    else if (extrasDirty && tab !== 'design') saveExtras.mutate(extras);
    else saveLayout.mutate({ screen, layout });
  };
  return (
    <div className="min-h-screen bg-[#f5f6f8] text-slate-950">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between gap-3 px-4">
          <div>
            <div className="text-sm font-semibold tracking-tight">
              FOH Visual Builder
            </div>
            <div className="text-[11px] text-slate-500">
              Figma-style design workspace ·{' '}
              {globalView ? 'Global settings' : TITLES[screen]}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 rounded-full border px-1">
              <button
                title="Undo (Ctrl+Z)"
                disabled={!canUndo}
                onClick={undo}
                className="grid h-8 w-8 place-items-center rounded-full disabled:opacity-30"
              >
                <Undo2 className="h-4 w-4" />
              </button>
              <button
                title="Redo (Ctrl+Shift+Z)"
                disabled={!canRedo}
                onClick={redo}
                className="grid h-8 w-8 place-items-center rounded-full disabled:opacity-30"
              >
                <Redo2 className="h-4 w-4" />
              </button>
            </div>
            <a
              href={liveUrl}
              target="_blank"
              rel="noreferrer"
              className="hidden items-center gap-1 rounded-full px-3 py-2 text-xs sm:flex"
            >
              Open live screen <ExternalLink className="h-3.5 w-3.5" />
            </a>
            {extrasDirty && (
              <Button
                variant="outline"
                className="h-9 rounded-full"
                disabled={saveExtras.isPending}
                onClick={() => saveExtras.mutate(extras)}
              >
                Save styles & comments
              </Button>
            )}
            <Button
              className="h-9 rounded-full"
              disabled={!canSave}
              onClick={doSave}
            >
              <Save className="mr-1.5 h-3.5 w-3.5" />
              {saveLayout.isPending || saveGlobal.isPending
                ? 'Saving…'
                : globalView
                  ? 'Save global settings'
                  : 'Save to D3 FOH'}
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto grid max-w-[1600px] gap-4 p-3 md:p-5 xl:grid-cols-[250px_minmax(0,1fr)_300px]">
        <aside className="order-2 rounded-2xl border bg-white p-4 xl:order-1">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Workspace
            </div>
            <span className="rounded-full bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-700">
              D3 FOH
            </span>
          </div>
          <button
            onClick={() => {
              setGlobalView(true);
              setInnerSelection(null);
            }}
            className={cn(
              'mt-3 flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold',
              globalView
                ? 'bg-blue-600 text-white'
                : 'bg-blue-50 text-blue-800 hover:bg-blue-100',
            )}
          >
            <Settings2 className="h-4 w-4" />
            Global settings
          </button>
          <label className="relative mt-4 block">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              aria-label="Filter screens"
              placeholder="Find a screen"
              value={screenFilter}
              onChange={(e) => setScreenFilter(e.target.value)}
              className="h-9 w-full rounded-lg border pl-9 pr-3 text-xs"
            />
          </label>
          <div className="mt-2 max-h-44 space-y-1 overflow-auto">
            {(Object.keys(TITLES) as VisualScreen[])
              .filter((id) =>
                TITLES[id].toLowerCase().includes(screenFilter.toLowerCase()),
              )
              .map((id) => (
                <button
                  key={id}
                  onClick={() => {
                    setGlobalView(false);
                    setInnerSelection(null);
                    setScreen(id);
                  }}
                  className={cn(
                    'w-full rounded-xl px-3 py-2 text-left text-sm',
                    !globalView && screen === id
                      ? 'bg-slate-950 text-white'
                      : 'text-slate-600 hover:bg-slate-100',
                  )}
                >
                  {TITLES[id]}
                </button>
              ))}
          </div>
          <div className="mt-4 border-t pt-4">
            <div className="flex items-baseline justify-between">
              <div className="text-sm font-semibold">Layers</div>
              <span className="text-[10px] text-slate-400">
                {layers.length} top level
              </span>
            </div>
            <p className="mb-1 mt-1 text-[11px] text-slate-500">
              Ctrl/⌘-click for multi-select. Drag to reorder.
            </p>
            <LayersPanel
              layers={layers}
              selected={design.selectedIds}
              locked={Object.fromEntries(
                [
                  ...new Set([...topIds, ...currentInventory.map((l) => l.id)]),
                ].map((id) => [id, isLocked(id)]),
              )}
              visible={Object.fromEntries(
                [
                  ...new Set([...topIds, ...currentInventory.map((l) => l.id)]),
                ].map((id) => [id, isVisible(id)]),
              )}
              movable={(id) =>
                screen === 'navigation' ||
                (canReorder(screen) && topIds.includes(id))
              }
              onSelect={onLayerSelect}
              onToggleLock={toggleLock}
              onToggleVisible={toggleVisible}
              onReorder={(from, to) =>
                screen === 'navigation'
                  ? reorderNav(from as NavId, topIds.indexOf(to))
                  : reorder(from, to)
              }
            />
          </div>
          <div className="mt-4 border-t pt-4">
            <div className="text-xs font-medium">Selection order</div>
            <p className="mt-1 text-[10px] leading-4 text-slate-500">
              {globalView
                ? 'Global settings apply to all 13 roster screens.'
                : orderText}
            </p>
            <button
              onClick={reset}
              disabled={saveLayout.isPending || query.isLoading}
              className="mt-2 flex items-center gap-2 rounded-full px-2 py-2 text-xs text-slate-500 disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset screen
            </button>
          </div>
        </aside>
        <LiveCanvas
          screen={screen}
          layout={layout}
          pageContent={contentEditor.content}
          globalSettings={globalSettings}
          selected={innerSelection?.id ?? selected}
          selectedIds={design.selectedIds}
          onLayers={onLayers}
          onBounds={(rect) => setDesign((d) => ({ ...d, bounds: rect }))}
          dirty={dirty}
          title={TITLES[screen]}
          editMode={editMode}
          onEditMode={setEditMode}
          onSelect={handleSelect}
          bounds={design.bounds}
          comments={extras.comments}
          commentMode={commentMode}
          onCommentMode={setCommentMode}
          onAddPin={onAddPin}
          onSelectComment={onSelectComment}
        />
        <aside className="order-3 rounded-2xl border bg-white p-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Properties
          </div>
          {globalView && globalQuery.isError && (
            <p role="alert" className="mt-3 text-xs text-red-600">
              {globalQuery.error.message}
            </p>
          )}
          {query.isError && (
            <p role="alert" className="mt-3 text-xs text-red-600">
              {query.error.message}
            </p>
          )}
          <PropertiesPanel
            tab={tab}
            onTab={setTab}
            globalView={globalView}
            screen={screen}
            selectedIds={design.selectedIds}
            labels={LABELS}
            layout={layout}
            onStyle={applyStyle}
            onVisible={(v) => setVisible(selected, v)}
            onLock={(v) => setLock(selected, v)}
            width={layout.settings.width}
            accent={layout.settings.accent}
            onWidth={(v) => setSetting('width', v)}
            onAccent={(v) => setSetting('accent', v)}
            nav={nav}
            onNav={setNav}
            innerSelection={innerSelection}
            contentEditor={contentEditor}
            onInnerSelect={setInnerSelection}
            globalSettings={globalSettings}
            onGlobal={onGlobal}
            globalDisabled={globalQuery.isPending || globalQuery.isError}
            extras={extras}
            onExtras={onExtras}
            comments={extras.comments}
            onAddComment={(body) =>
              onExtras((e) => ({
                ...e,
                comments: [
                  ...e.comments,
                  {
                    id: newId(),
                    screen,
                    elementId: selected,
                    x: 0.5,
                    y: 0.5,
                    body,
                    author: 'Designer',
                    createdAt: new Date().toISOString(),
                    resolved: false,
                  },
                ],
              }))
            }
            onResolveComment={(id) =>
              onExtras((e) => ({
                ...e,
                comments: e.comments.map((c) =>
                  c.id === id ? { ...c, resolved: !c.resolved } : c,
                ),
              }))
            }
            onDeleteComment={(id) =>
              onExtras((e) => ({
                ...e,
                comments: e.comments.filter((c) => c.id !== id),
              }))
            }
            disabled={
              contentEditor.query.isPending || contentEditor.query.isError
            }
          />
          <div className="mt-4 rounded-xl bg-blue-50 p-3 text-xs leading-5 text-blue-900">
            <Check className="mr-1 inline h-4 w-4" />
            Content autosaves. Layout, styles and comments save separately.
            Ctrl+Z undoes, Ctrl+B switches to Browse, C pins a comment.
          </div>
        </aside>
      </main>
    </div>
  );
}
