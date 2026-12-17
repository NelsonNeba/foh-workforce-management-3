import { useState } from 'react';
import { ElementInspector } from './element-inspector';
import { GlobalInspector } from './global-inspector';
import type { GlobalSettings } from '../lib/global-settings';
import type {
  DesignComment,
  DesignComponent,
  DesignExtras,
  ColorStyle,
  TextStyle,
} from '../lib/design-extras';
import { newId } from '../lib/design-extras';
import type { ElementSelection, ElementContent } from '../lib/page-content';
import type {
  NavConfig,
  VisualScreen,
  VisualSettings,
  ElementStyle,
  VisualLayout,
} from '../lib/visual-design';
import type { usePageContent } from '../lib/use-page-content';
import { cn } from '@project/components/lib/utils';
export type Tab = 'design' | 'content' | 'inspect' | 'styles' | 'comments';
const TABS: { id: Tab; label: string }[] = [
  { id: 'design', label: 'Design' },
  { id: 'content', label: 'Content' },
  { id: 'inspect', label: 'Inspect' },
  { id: 'styles', label: 'Styles' },
  { id: 'comments', label: 'Comments' },
];
const field = 'mt-1.5 h-10 w-full rounded-lg border bg-white px-3 text-sm';
type Props = {
  tab: Tab;
  onTab: (t: Tab) => void;
  globalView: boolean;
  screen: VisualScreen;
  selectedIds: string[];
  labels: Record<string, string>;
  layout: VisualLayout;
  onStyle: (patch: Partial<ElementStyle> & Partial<ElementContent>) => void;
  onVisible: (v: boolean) => void;
  onLock: (v: boolean) => void;
  width: VisualSettings['width'];
  accent: VisualSettings['accent'];
  onWidth: (v: VisualSettings['width']) => void;
  onAccent: (v: VisualSettings['accent']) => void;
  nav: NavConfig;
  onNav: (fn: (n: NavConfig) => NavConfig) => void;
  innerSelection: ElementSelection | null;
  contentEditor: ReturnType<typeof usePageContent>;
  onInnerSelect: (s: ElementSelection | null) => void;
  globalSettings: GlobalSettings;
  onGlobal: (key: keyof GlobalSettings, value: never) => void;
  globalDisabled: boolean;
  extras: DesignExtras;
  onExtras: (fn: (e: DesignExtras) => DesignExtras) => void;
  comments: DesignComment[];
  onAddComment: (body: string) => void;
  onResolveComment: (id: string) => void;
  onDeleteComment: (id: string) => void;
  disabled: boolean;
};
export function PropertiesPanel(p: Props) {
  const [colorName, setColorName] = useState(''),
    [textName, setTextName] = useState(''),
    [componentName, setComponentName] = useState(''),
    [comment, setComment] = useState('');
  const selectedInner = p.innerSelection;
  const override = selectedInner
    ? (p.contentEditor.content[selectedInner.blockId]?.elements[
        selectedInner.id
      ] ?? {})
    : {};
  const element = {
    ...({
      visible: true,
      tone: 'surface',
      size: 'standard',
      corners: 'rounded',
    } as ElementStyle),
    ...(selectedInner
      ? selectedInner.defaults
      : p.layout.elements[p.selectedIds[0]]),
    ...override,
  } as ElementStyle & ElementContent;
  const values = element as unknown as Record<string, unknown>;
  const numberInput = (
    label: string,
    key: keyof ElementContent,
    min: number,
    max: number,
    step = 1,
  ) => (
    <label className="block text-[11px] text-slate-500">
      {label}
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        className="mt-1 h-9 w-full rounded-lg border px-2 text-xs"
        value={String(values[key] ?? '')}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (e.target.value !== '' && Number.isFinite(n))
            p.onStyle({
              [key]: n,
            } as Partial<ElementStyle> & Partial<ElementContent>);
        }}
      />
    </label>
  );
  const choiceInput = (
    label: string,
    key: keyof ElementContent,
    options: string[],
  ) => (
    <label className="block text-[11px] text-slate-500">
      {label}
      <select
        className="mt-1 h-9 w-full rounded-lg border px-2 text-xs"
        value={String(values[key] ?? '')}
        onChange={(e) =>
          p.onStyle({
            [key]: e.target.value,
          } as Partial<ElementStyle> & Partial<ElementContent>)
        }
      >
        <option value="">Default</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
  const addColor = () => {
    if (!colorName.trim()) return;
    p.onExtras((e) => ({
      ...e,
      colorStyles: [
        ...e.colorStyles,
        {
          id: newId(),
          name: colorName.trim(),
          color: element.background ?? '#1766a4',
        },
      ],
    }));
    setColorName('');
  };
  const addText = () => {
    if (!textName.trim()) return;
    p.onExtras((e) => ({
      ...e,
      textStyles: [
        ...e.textStyles,
        {
          id: newId(),
          name: textName.trim(),
          fontSize: selectedInner
            ? Number(selectedInner.defaults.fontSize ?? 14)
            : 14,
          fontWeight: (selectedInner?.defaults.fontWeight ??
            '400') as TextStyle['fontWeight'],
          color: selectedInner?.defaults.color ?? '#111827',
        },
      ],
    }));
    setTextName('');
  };
  const addComponent = () => {
    if (!componentName.trim() || !selectedInner) return;
    const style: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(selectedInner.defaults))
      if (v !== undefined && (typeof v === 'string' || typeof v === 'number'))
        style[k] = v;
    p.onExtras((e) => ({
      ...e,
      components: [
        ...e.components,
        {
          id: newId(),
          name: componentName.trim(),
          kind:
            selectedInner.kind === 'section'
              ? 'card'
              : selectedInner.kind === 'heading'
                ? 'text'
                : selectedInner.kind,
          style,
        },
      ],
    }));
    setComponentName('');
  };
  const applyComponent = (component: DesignComponent) => {
    if (!selectedInner) return;
    p.contentEditor.update(selectedInner.blockId, (b) => ({
      ...b,
      elements: {
        ...b.elements,
        [selectedInner.id]: {
          ...b.elements[selectedInner.id],
          ...component.style,
        },
      },
    }));
  };
  return (
    <div>
      <div className="flex gap-1 rounded-xl border bg-slate-50 p-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => p.onTab(t.id)}
            className={cn(
              'flex-1 rounded-lg px-1 py-1.5 text-[11px] font-medium',
              p.tab === t.id
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      {p.tab === 'design' && (
        <div>
          {p.globalView && (
            <>
              <div className="mt-4 text-xs font-semibold">
                Global design system
              </div>
              <GlobalInspector
                value={p.globalSettings}
                disabled={p.globalDisabled}
                onChange={(k, v) => p.onGlobal(k, v as never)}
              />
            </>
          )}
          {!p.globalView && (
            <>
              {p.screen === 'navigation' && (
                <div className="mt-4 space-y-3 rounded-xl border bg-slate-50 p-3">
                  <div className="text-xs font-semibold">Navigation item</div>
                  <label className="block text-xs">
                    Label
                    <input
                      className={field}
                      value={p.nav.labels[p.selectedIds[0]] ?? ''}
                      placeholder="Default label"
                      onChange={(e) =>
                        p.onNav((n) => ({
                          ...n,
                          labels: {
                            ...n.labels,
                            [p.selectedIds[0]]: e.target.value.slice(0, 40),
                          },
                        }))
                      }
                    />
                  </label>
                  <label className="block text-xs">
                    Phone shortcut
                    <select
                      className={field}
                      value={p.nav.quick.indexOf(p.selectedIds[0] as never)}
                      onChange={(e) =>
                        p.onNav((n) => {
                          const id = p.selectedIds[0] as never;
                          const next = n.quick.filter((x) => x !== id);
                          const i = Number(e.target.value);
                          if (i >= 0) next.splice(i, 0, id);
                          return { ...n, quick: next.slice(0, 5) };
                        })
                      }
                    >
                      <option value={-1}>Not in quick tabs</option>
                      {[0, 1, 2, 3, 4].map((i) => (
                        <option key={i} value={i}>
                          Position {i + 1}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-xs">
                    Style
                    <select
                      className={field}
                      value={p.nav.style}
                      onChange={(e) =>
                        p.onNav((n) => ({
                          ...n,
                          style: e.target.value as NavConfig['style'],
                        }))
                      }
                    >
                      <option value="pill">Pill</option>
                      <option value="plain">Plain</option>
                    </select>
                  </label>
                  <label className="block text-xs">
                    Density
                    <select
                      className={field}
                      value={p.nav.density}
                      onChange={(e) =>
                        p.onNav((n) => ({
                          ...n,
                          density: e.target.value as NavConfig['density'],
                        }))
                      }
                    >
                      <option value="comfortable">Comfortable</option>
                      <option value="compact">Compact</option>
                    </select>
                  </label>
                  <label className="block text-xs">
                    Nav background
                    <input
                      type="color"
                      className="mt-1.5 h-10 w-full rounded-lg border p-1"
                      value={p.nav.background ?? '#101827'}
                      onChange={(e) =>
                        p.onNav((n) => ({ ...n, background: e.target.value }))
                      }
                    />
                  </label>
                  <label className="block text-xs">
                    Nav text
                    <input
                      type="color"
                      className="mt-1.5 h-10 w-full rounded-lg border p-1"
                      value={p.nav.color ?? '#ffffff'}
                      onChange={(e) =>
                        p.onNav((n) => ({ ...n, color: e.target.value }))
                      }
                    />
                  </label>
                </div>
              )}
              <div className="mt-4 text-xs font-medium">
                {p.selectedIds.length > 1
                  ? p.selectedIds.length + ' elements selected'
                  : (p.labels[p.selectedIds[0]] ?? p.selectedIds[0])}
              </div>
              <fieldset disabled={p.disabled} className="space-y-3">
                <label className="mt-3 block text-xs">
                  Tone
                  <select
                    className={field}
                    value={element.tone}
                    onChange={(e) =>
                      p.onStyle({
                        tone: e.target.value as ElementStyle['tone'],
                      })
                    }
                  >
                    <option value="surface">Surface</option>
                    <option value="accent">Accent</option>
                    <option value="muted">Muted</option>
                  </select>
                </label>
                <label className="block text-xs">
                  Background
                  <input
                    type="color"
                    className="mt-1.5 h-10 w-full rounded-lg border p-1"
                    value={element.background ?? '#ffffff'}
                    onChange={(e) => p.onStyle({ background: e.target.value })}
                  />
                </label>
                <label className="block text-xs">
                  Border color
                  <input
                    type="color"
                    className="mt-1.5 h-10 w-full rounded-lg border p-1"
                    value={element.borderColor ?? '#cbd5e1'}
                    onChange={(e) => p.onStyle({ borderColor: e.target.value })}
                  />
                </label>
                <label className="block text-xs">
                  Text color
                  <input
                    type="color"
                    className="mt-1.5 h-10 w-full rounded-lg border p-1"
                    value={element.color ?? '#1e293b'}
                    onChange={(e) => p.onStyle({ color: e.target.value })}
                  />
                </label>
                <label className="block text-xs">
                  Text size
                  <select
                    className={field}
                    value={element.size}
                    onChange={(e) =>
                      p.onStyle({
                        size: e.target.value as ElementStyle['size'],
                      })
                    }
                  >
                    <option value="compact">Compact</option>
                    <option value="standard">Standard</option>
                    <option value="large">Large</option>
                  </select>
                </label>
                <label className="block text-xs">
                  Corners
                  <select
                    className={field}
                    value={element.corners}
                    onChange={(e) =>
                      p.onStyle({
                        corners: e.target.value as ElementStyle['corners'],
                      })
                    }
                  >
                    <option value="square">Square</option>
                    <option value="rounded">Rounded</option>
                    <option value="pill">Pill</option>
                  </select>
                </label>
                <label className="block text-xs">
                  Spacing · {element.padding ?? 12}px
                  <input
                    type="range"
                    min="0"
                    max="40"
                    value={element.padding ?? 12}
                    onChange={(e) =>
                      p.onStyle({ padding: Number(e.target.value) })
                    }
                    className="mt-2 w-full accent-blue-600"
                  />
                </label>
                <div className="border-t pt-3">
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Size & spacing
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {numberInput('Width (px)', 'width', 1, 4000)}
                    {numberInput('Height (px)', 'height', 20, 1600)}
                    {numberInput('Left padding', 'paddingLeft', 0, 240)}
                    {numberInput('Right padding', 'paddingRight', 0, 240)}
                    {numberInput('Top margin', 'marginTop', -240, 240)}
                    {numberInput('Bottom margin', 'marginBottom', -240, 240)}
                    {numberInput('Gap', 'gap', 0, 240)}
                    {numberInput('Opacity', 'opacity', 0, 1, 0.05)}
                    {numberInput('Border width', 'borderWidth', 0, 24)}
                    {numberInput('Corner radius', 'borderRadius', 0, 160)}
                    {numberInput('Line height', 'lineHeight', 0.5, 5, 0.1)}
                    {numberInput('Letter spacing', 'letterSpacing', -10, 40, 0.5)}
                    {numberInput('X offset', 'x', -4000, 4000)}
                    {numberInput('Y offset', 'y', -4000, 4000)}
                    {numberInput('Rotation', 'rotation', -360, 360)}
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {choiceInput('Display', 'display', ['block', 'flex', 'grid', 'inline-flex'])}
                    {choiceInput('Direction', 'direction', ['row', 'column'])}
                    {choiceInput('Justify', 'justify', ['flex-start', 'center', 'flex-end', 'space-between', 'space-around'])}
                    {choiceInput('Align items', 'itemsAlign', ['stretch', 'flex-start', 'center', 'flex-end'])}
                    {choiceInput('Text align', 'align', ['left', 'center', 'right'])}
                    {choiceInput('Aspect ratio', 'aspectRatio', ['auto', '1/1', '4/3', '16/9', '3/2'])}
                  </div>
                  <label className="mt-3 block text-xs">
                    Fill (SVG)
                    <input
                      type="color"
                      className="mt-1.5 h-10 w-full rounded-lg border p-1"
                      value={String(values.fill ?? '#1766a4')}
                      onChange={(e) => p.onStyle({ fill: e.target.value })}
                    />
                  </label>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => p.onVisible(element.visible === false)}
                    className="flex-1 rounded-lg border py-2 text-xs"
                  >
                    {element.visible === false ? 'Show' : 'Hide'} element
                  </button>
                  <button
                    onClick={() => p.onLock(true)}
                    className="flex-1 rounded-lg border py-2 text-xs"
                  >
                    Lock
                  </button>
                </div>
                <label className="block text-xs">
                  Apply color style
                  <select
                    className={field}
                    value=""
                    onChange={(e) => {
                      const style = p.extras.colorStyles.find(
                        (s) => s.id === e.target.value,
                      );
                      if (style) p.onStyle({ background: style.color });
                    }}
                  >
                    <option value="">Choose…</option>
                    {p.extras.colorStyles.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} · {s.color}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs">
                  Apply text style
                  <select
                    className={field}
                    value=""
                    onChange={(e) => {
                      const style = p.extras.textStyles.find(
                        (s) => s.id === e.target.value,
                      );
                      if (style)
                        p.onStyle({
                          color: style.color,
                          fontSize: style.fontSize,
                        });
                    }}
                  >
                    <option value="">Choose…</option>
                    {p.extras.textStyles.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} · {styleSummary(s)}
                      </option>
                    ))}
                  </select>
                </label>
              </fieldset>
              <label className="mt-4 block text-xs">
                Screen content width
                <select
                  className={field}
                  value={p.width}
                  onChange={(e) =>
                    p.onWidth(e.target.value as VisualSettings['width'])
                  }
                >
                  <option value="compact">Compact</option>
                  <option value="standard">Standard</option>
                  <option value="wide">Wide</option>
                </select>
              </label>
              <div className="mt-3 text-xs">Screen accent</div>
              <div className="mt-2 grid grid-cols-4 gap-2">
                {(['blue', 'teal', 'violet', 'amber'] as const).map((c) => (
                  <button
                    key={c}
                    onClick={() => p.onAccent(c)}
                    aria-label={c}
                    className={cn(
                      'h-8 rounded-lg',
                      p.accent === c ? 'ring-2 ring-slate-900' : '',
                    )}
                    style={{
                      backgroundColor:
                        'hsl(' +
                        {
                          blue: '203.8863 88.2845% 37%',
                          teal: '173 78% 27%',
                          violet: '263 70% 48%',
                          amber: '32 85% 42%',
                        }[c] +
                        ')',
                    }}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      )}
      {p.tab === 'content' &&
        (selectedInner ? (
          <ElementInspector
            key={selectedInner.id}
            selection={selectedInner}
            block={p.contentEditor.content[selectedInner.blockId]}
            disabled={
              p.contentEditor.query.isPending || p.contentEditor.query.isError
            }
            status={
              p.contentEditor.query.isError
                ? 'Unable to load content'
                : p.contentEditor.status(selectedInner.blockId)
            }
            onRetry={() => {
              if (p.contentEditor.query.isError)
                void p.contentEditor.query.refetch();
              else p.contentEditor.retry(selectedInner.blockId);
            }}
            onChange={(fn) => p.contentEditor.update(selectedInner.blockId, fn)}
            onSelect={p.onInnerSelect}
          />
        ) : (
          <p className="mt-4 text-xs leading-5 text-slate-500">
            Select an element in the layers tree or click one in the live canvas
            to edit its content.
          </p>
        ))}
      {p.tab === 'inspect' && (
        <div className="mt-4 space-y-3">
          <div className="text-xs font-semibold">Selection</div>
          <pre className="max-h-52 overflow-auto rounded-lg bg-slate-950 p-3 text-[10px] leading-4 text-emerald-300">
            {JSON.stringify(
              {
                screen: p.screen,
                selected: p.selectedIds,
                inner: selectedInner && {
                  id: selectedInner.id,
                  kind: selectedInner.kind,
                  blockId: selectedInner.blockId,
                  defaults: selectedInner.defaults,
                },
                style: element,
              },
              null,
              2,
            )}
          </pre>
          <div className="text-xs font-semibold">Screen layout</div>
          <pre className="max-h-52 overflow-auto rounded-lg bg-slate-950 p-3 text-[10px] leading-4 text-emerald-300">
            {JSON.stringify(p.layout, null, 2)}
          </pre>
        </div>
      )}
      {p.tab === 'styles' && (
        <div className="mt-4 space-y-4">
          <section>
            <div className="text-xs font-semibold">Color styles</div>
            <div className="mt-2 flex gap-2">
              <input
                className={field}
                placeholder="Style name"
                value={colorName}
                onChange={(e) => setColorName(e.target.value)}
              />
              <button
                onClick={addColor}
                className="shrink-0 rounded-lg bg-blue-600 px-3 text-xs text-white"
              >
                Add
              </button>
            </div>
            {p.extras.colorStyles.map((s) => (
              <div
                key={s.id}
                className="mt-2 flex items-center gap-2 rounded-lg border p-2 text-xs"
              >
                <i
                  className="h-5 w-5 rounded"
                  style={{ background: s.color }}
                />
                <span className="flex-1 truncate">{s.name}</span>
                <button
                  onClick={() =>
                    p.onExtras((e) => ({
                      ...e,
                      colorStyles: e.colorStyles.filter((x) => x.id !== s.id),
                    }))
                  }
                  className="text-red-600"
                >
                  ×
                </button>
              </div>
            ))}
          </section>
          <section>
            <div className="text-xs font-semibold">Text styles</div>
            <div className="mt-2 flex gap-2">
              <input
                className={field}
                placeholder="Style name"
                value={textName}
                onChange={(e) => setTextName(e.target.value)}
              />
              <button
                onClick={addText}
                className="shrink-0 rounded-lg bg-blue-600 px-3 text-xs text-white"
              >
                Add
              </button>
            </div>
            {p.extras.textStyles.map((s) => (
              <div
                key={s.id}
                className="mt-2 flex items-center gap-2 rounded-lg border p-2 text-xs"
              >
                <span
                  className="flex-1 truncate"
                  style={{
                    fontSize: Math.min(18, s.fontSize),
                    fontWeight: s.fontWeight,
                    color: s.color,
                  }}
                >
                  {s.name}
                </span>
                <button
                  onClick={() =>
                    p.onExtras((e) => ({
                      ...e,
                      textStyles: e.textStyles.filter((x) => x.id !== s.id),
                    }))
                  }
                  className="text-red-600"
                >
                  ×
                </button>
              </div>
            ))}
          </section>
          <section>
            <div className="text-xs font-semibold">Components</div>
            <p className="mt-1 text-[11px] text-slate-500">
              Save the selected element as a reusable instance, then apply it
              elsewhere.
            </p>
            <div className="mt-2 flex gap-2">
              <input
                className={field}
                placeholder="Component name"
                value={componentName}
                onChange={(e) => setComponentName(e.target.value)}
              />
              <button
                disabled={!selectedInner}
                onClick={addComponent}
                className="shrink-0 rounded-lg bg-blue-600 px-3 text-xs text-white disabled:opacity-40"
              >
                Save
              </button>
            </div>
            {p.extras.components.map((c) => (
              <div
                key={c.id}
                className="mt-2 flex items-center gap-2 rounded-lg border p-2 text-xs"
              >
                <span className="flex-1 truncate">
                  {c.name} <span className="text-slate-400">· {c.kind}</span>
                </span>
                <button
                  onClick={() => applyComponent(c)}
                  className="text-blue-600"
                >
                  Apply
                </button>
                <button
                  onClick={() =>
                    p.onExtras((e) => ({
                      ...e,
                      components: e.components.filter((x) => x.id !== c.id),
                    }))
                  }
                  className="text-red-600"
                >
                  ×
                </button>
              </div>
            ))}
          </section>
        </div>
      )}
      {p.tab === 'comments' && (
        <div className="mt-4">
          <div className="text-xs font-semibold">
            Pinned comments · {p.screen}
          </div>
          <div className="mt-2 flex gap-2">
            <input
              className={field}
              placeholder="Add a comment"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && comment.trim()) {
                  p.onAddComment(comment.trim());
                  setComment('');
                }
              }}
            />
            <button
              disabled={!comment.trim()}
              onClick={() => {
                p.onAddComment(comment.trim());
                setComment('');
              }}
              className="shrink-0 rounded-lg bg-blue-600 px-3 text-xs text-white disabled:opacity-40"
            >
              Pin
            </button>
          </div>
          {p.comments.map((c) => (
            <div
              key={c.id}
              className={cn(
                'mt-2 rounded-lg border p-2 text-xs',
                c.resolved && 'opacity-50',
              )}
            >
              <div className="flex items-center gap-2">
                <span className="flex-1 font-medium">{c.author}</span>
                <span className="text-[10px] text-slate-400">
                  {Math.round(c.x * 100)}%, {Math.round(c.y * 100)}%
                </span>
              </div>
              <p className="mt-1 whitespace-pre-wrap">{c.body}</p>
              <div className="mt-2 flex gap-3">
                <button
                  onClick={() => p.onResolveComment(c.id)}
                  className="text-blue-600"
                >
                  {c.resolved ? 'Reopen' : 'Resolve'}
                </button>
                <button
                  onClick={() => p.onDeleteComment(c.id)}
                  className="text-red-600"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
          {!p.comments.length && (
            <p className="mt-3 text-xs text-slate-500">
              No comments on this screen yet. Enable the comment tool in the
              canvas and click a spot to pin one.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
function styleSummary(s: TextStyle) {
  return s.fontSize + 'px / ' + s.fontWeight;
}
