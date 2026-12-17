import { useState } from 'react';
import { MarkdownEditor } from '@project/components/markdown-editor';
import {
  elementContentSchema,
  type ElementContent,
  type ElementSelection,
  type BlockContent,
  type ContentItem,
} from '../lib/page-content';
type Props = {
  selection: ElementSelection;
  block?: BlockContent;
  disabled: boolean;
  status: string;
  onChange: (fn: (block: BlockContent) => BlockContent) => void;
  onSelect: (value: ElementSelection) => void;
  onRetry: () => void;
};
const inputClass = 'mt-1.5 w-full rounded-lg border bg-white px-3 py-2 text-sm';
export function ElementInspector({
  selection: s,
  block,
  disabled,
  status,
  onChange,
  onSelect,
  onRetry,
}: Props) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const value = { ...s.defaults, ...block?.elements[s.id] };
  const set = <K extends keyof ElementContent>(
    key: K,
    next: ElementContent[K],
  ) => {
    const parsed = elementContentSchema.safeParse({ [key]: next });
    if (!parsed.success) {
      setErrors((v) => ({ ...v, [key]: parsed.error.issues[0].message }));
      return;
    }
    setErrors((v) => ({ ...v, [key]: '' }));
    onChange((b) => ({
      ...b,
      elements: { ...b.elements, [s.id]: { ...b.elements[s.id], [key]: next } },
    }));
  };
  const field = (
    label: string,
    key: keyof ElementContent,
    type = 'text',
    min?: number,
    max?: number,
    step?: number,
  ) => (
    <label className="mt-3 block text-xs font-medium">
      {label}
      <input
        type={type}
        min={min}
        max={max}
        step={step}
        className={inputClass}
        value={inputs[key] ?? value[key] ?? ''}
        onChange={(e) => {
          const raw = e.target.value;
          setInputs((v) => ({ ...v, [key]: raw }));
          if (type === 'number') {
            const n = Number(raw);
            if (!raw || !Number.isFinite(n)) return;
            set(key, n as never);
          } else set(key, raw as never);
        }}
      />
      {errors[key] && (
        <span role="alert" className="mt-1 block text-red-600">
          {errors[key]}
        </span>
      )}
    </label>
  );
  const color = (
    label: string,
    key: 'color' | 'background' | 'borderColor' | 'fill',
  ) => (
    <label className="mt-3 block text-xs font-medium">
      {label}
      <input
        aria-label={label}
        type="color"
        value={
          value[key] ??
          ({ background: '#ffffff', fill: '#1766a4', borderColor: '#cbd5e1' } as Record<string, string>)[
            key
          ] ??
          '#111827'
        }
        className="mt-1.5 h-10 w-full rounded-lg border p-1"
        onChange={(e) => set(key, e.target.value)}
      />
    </label>
  );
  const choose = (
    label: string,
    key: keyof ElementContent,
    options: string[],
  ) => (
    <label className="mt-3 block text-xs font-medium">
      {label}
      <select
        className={inputClass}
        value={String(value[key] ?? '')}
        onChange={(e) => set(key, e.target.value as never)}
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
  const section = s.kind === 'section' || s.kind === 'card';
  const items = block?.items[s.id] ?? [];
  const add = (type: ContentItem['type']) =>
    onChange((b) => ({
      ...b,
      items: {
        ...b.items,
        [s.id]: [
          ...(b.items[s.id] ?? []),
          {
            id: crypto.randomUUID(),
            type,
            title: 'New card',
            description: 'Add your content',
            button: 'Learn more',
          },
        ],
      },
    }));
  return (
    <div className="mt-4">
      <div className="text-sm font-semibold">Editing: {s.label}</div>
      <p className="mt-1 text-[11px] text-slate-500">
        {s.kind === 'card'
          ? 'Individual card'
          : s.kind === 'section'
            ? 'Section container'
            : 'Individual ' + s.kind}
      </p>
      <div className="mt-2 flex flex-wrap gap-1">
        {s.parents.slice(-6).map((p, i) => (
          <button
            key={p.id}
            onClick={() =>
              onSelect({
                ...p,
                parents: s.parents.slice(
                  0,
                  s.parents.findIndex((x) => x.id === p.id),
                ),
              })
            }
            className="rounded border px-2 py-1 text-[10px] text-blue-700"
          >
            {p.label} {i + 1}
          </button>
        ))}
      </div>
      <div
        role="status"
        className={
          'mt-3 text-xs ' +
          (status.startsWith('Save failed') ? 'text-red-600' : 'text-slate-500')
        }
      >
        {status}
        {status.startsWith('Save failed') && (
          <button className="ml-2 underline" onClick={onRetry}>
            Retry
          </button>
        )}
      </div>
      <fieldset disabled={disabled} className="disabled:opacity-50">
        {section ? (
          <>
            {color('Section background color', 'background')}
            {field('Top padding (px)', 'paddingTop', 'number', 0, 240)}
            {field('Bottom padding (px)', 'paddingBottom', 'number', 0, 240)}
            <label className="mt-3 block text-xs font-medium">
              Layout alignment
              <select
                className={inputClass}
                value={value.align ?? 'left'}
                onChange={(e) =>
                  set('align', e.target.value as ElementContent['align'])
                }
              >
                {['left', 'center', 'right'].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            {s.canAdd && (
              <div className="mt-4 border-t pt-3">
                <div className="text-xs font-medium">Repeating items</div>
                <div className="mt-2 flex gap-1">
                  <button
                    disabled={items.length >= 100}
                    onClick={() => add('card')}
                    className="rounded-lg bg-blue-600 px-3 py-2 text-xs text-white"
                  >
                    + Add Item
                  </button>
                  <select
                    aria-label="Add another element"
                    className="min-w-0 flex-1 rounded-lg border text-xs"
                    value=""
                    onChange={(e) => {
                      if (e.target.value)
                        add(e.target.value as ContentItem['type']);
                    }}
                  >
                    <option value="">Add element…</option>
                    <option value="text">Text</option>
                    <option value="button">Button</option>
                    <option value="image">Image</option>
                  </select>
                </div>
                {items.map((item, index) => (
                  <div
                    key={item.id}
                    className="mt-2 flex items-center gap-2 rounded border p-2 text-xs"
                  >
                    <span className="flex-1">
                      {item.type} {index + 1}
                    </span>
                    <button
                      aria-label={'Move item ' + (index + 1) + ' up'}
                      disabled={index === 0}
                      onClick={() =>
                        onChange((b) => {
                          const next = [...(b.items[s.id] ?? [])];
                          [next[index - 1], next[index]] = [
                            next[index],
                            next[index - 1],
                          ];
                          return { ...b, items: { ...b.items, [s.id]: next } };
                        })
                      }
                    >
                      ↑
                    </button>
                    <button
                      aria-label={'Move item ' + (index + 1) + ' down'}
                      disabled={index === items.length - 1}
                      onClick={() =>
                        onChange((b) => {
                          const next = [...(b.items[s.id] ?? [])];
                          [next[index + 1], next[index]] = [
                            next[index],
                            next[index + 1],
                          ];
                          return { ...b, items: { ...b.items, [s.id]: next } };
                        })
                      }
                    >
                      ↓
                    </button>
                    <button
                      aria-label={'Remove item ' + (index + 1)}
                      onClick={() =>
                        onChange((b) => ({
                          ...b,
                          items: {
                            ...b.items,
                            [s.id]: (b.items[s.id] ?? []).filter(
                              (x) => x.id !== item.id,
                            ),
                          },
                        }))
                      }
                      className="text-red-600"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : s.kind === 'image' ? (
          <>
            {field('Image URL', 'src')}
            {field('Alt text', 'alt')}
            <label className="mt-3 block text-xs font-medium">
              Aspect ratio
              <select
                className={inputClass}
                value={value.aspectRatio ?? 'auto'}
                onChange={(e) =>
                  set(
                    'aspectRatio',
                    e.target.value as ElementContent['aspectRatio'],
                  )
                }
              >
                {['auto', '1/1', '4/3', '16/9', '3/2'].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            {field('Height (px)', 'height', 'number', 20, 1600)}
            {field('Border radius (px)', 'borderRadius', 'number', 0, 160)}
          </>
        ) : s.kind === 'button' ? (
          <>
            {field('Button text', 'text')}
            {field('URL / link target', 'href')}
            <label className="mt-3 block text-xs font-medium">
              Open link
              <select
                className={inputClass}
                value={value.target ?? '_self'}
                onChange={(e) =>
                  set('target', e.target.value as ElementContent['target'])
                }
              >
                <option value="_self">Same tab</option>
                <option value="_blank">New tab</option>
              </select>
            </label>
            {color('Button background color', 'background')}
            {color('Text color', 'color')}
            {field('Border radius (px)', 'borderRadius', 'number', 0, 160)}
          </>
        ) : (
          <>
            <div className="mb-1 mt-3 text-xs font-medium">Rich text</div>
            <MarkdownEditor
              key={s.id}
              content={value.text ?? ''}
              onChange={(text) => set('text', text)}
              height="dynamic-sm"
              hideHeadings
              hideBlockquote
              hideBulletList
              hideOrderedList
            />
            {field('Font size (px)', 'fontSize', 'number', 8, 120)}
            <label className="mt-3 block text-xs font-medium">
              Font weight
              <select
                className={inputClass}
                value={value.fontWeight ?? '400'}
                onChange={(e) =>
                  set(
                    'fontWeight',
                    e.target.value as ElementContent['fontWeight'],
                  )
                }
              >
                {['300', '400', '500', '600', '700', '800', '900'].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            {color('Text color', 'color')}
          </>
        )}
        <div className="mt-4 border-t pt-3">
          <div className="text-xs font-medium">Layout & appearance</div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {field('Width (px)', 'width', 'number', 1, 4000)}
            {field('Height (px)', 'height', 'number', 20, 1600)}
            {field('Left padding', 'paddingLeft', 'number', 0, 240)}
            {field('Right padding', 'paddingRight', 'number', 0, 240)}
            {field('Top margin', 'marginTop', 'number', -240, 240)}
            {field('Bottom margin', 'marginBottom', 'number', -240, 240)}
            {field('Gap', 'gap', 'number', 0, 240)}
            {field('Opacity (0-1)', 'opacity', 'number', 0, 1, 0.05)}
            {field('Border width', 'borderWidth', 'number', 0, 24)}
            {field('Corner radius', 'borderRadius', 'number', 0, 160)}
            {field('Line height', 'lineHeight', 'number', 0.5, 5, 0.1)}
            {field('Letter spacing', 'letterSpacing', 'number', -10, 40, 0.5)}
            {field('X offset', 'x', 'number', -4000, 4000)}
            {field('Y offset', 'y', 'number', -4000, 4000)}
            {field('Rotation', 'rotation', 'number', -360, 360)}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {choose('Display', 'display', ['block', 'flex', 'grid', 'inline-flex'])}
            {choose('Direction', 'direction', ['row', 'column'])}
            {choose('Justify', 'justify', ['flex-start', 'center', 'flex-end', 'space-between', 'space-around'])}
            {choose('Align items', 'itemsAlign', ['stretch', 'flex-start', 'center', 'flex-end'])}
            {choose('Aspect ratio', 'aspectRatio', ['auto', '1/1', '4/3', '16/9', '3/2'])}
          </div>
          {color('Border color', 'borderColor')}
          {color('Fill (SVG)', 'fill')}
        </div>
        <button
          className="mt-4 text-xs text-slate-500 underline"
          onClick={() =>
            onChange((b) => {
              const elements = { ...b.elements };
              delete elements[s.id];
              return { ...b, elements };
            })
          }
        >
          Reset selected element
        </button>
        <p className="mt-3 text-[11px] leading-5 text-slate-500">
          Changes autosave and appear immediately in the canvas.
        </p>
      </fieldset>
    </div>
  );
}
