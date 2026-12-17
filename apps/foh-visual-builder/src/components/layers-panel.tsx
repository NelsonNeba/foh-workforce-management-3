import { useState } from 'react';
import {
  Box,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  GripVertical,
  Image as ImageIcon,
  Lock,
  MousePointer2,
  Square,
  Type,
  Unlock,
} from 'lucide-react';
import { cn } from '@project/components/lib/utils';
export type Layer = {
  id: string;
  label: string;
  kind:
    | 'block'
    | 'heading'
    | 'text'
    | 'button'
    | 'image'
    | 'card'
    | 'section'
    | 'nav';
  children: Layer[];
};
type Props = {
  layers: Layer[];
  selected: string[];
  locked: Record<string, boolean>;
  visible: Record<string, boolean>;
  movable: (id: string) => boolean;
  onSelect: (id: string, event: React.MouseEvent) => void;
  onToggleLock: (id: string) => void;
  onToggleVisible: (id: string) => void;
  onReorder: (from: string, to: string) => void;
};
const ICONS = {
  block: Box,
  heading: Type,
  text: Type,
  button: MousePointer2,
  image: ImageIcon,
  card: Square,
  section: Box,
  nav: MousePointer2,
};
function Row({
  layer,
  depth,
  props,
  drag,
  setDrag,
}: {
  layer: Layer;
  depth: number;
  props: Props;
  drag: string | null;
  setDrag: (v: string | null) => void;
}) {
  const [open, setOpen] = useState(depth < 1);
  const Icon = ICONS[layer.kind];
  const active = props.selected.includes(layer.id);
  const canMove = props.movable(layer.id);
  return (
    <div>
      <div
        className={cn(
          'group flex items-center gap-1 rounded-lg py-1 pr-1 text-xs',
          active
            ? 'bg-blue-600 text-white'
            : 'text-slate-700 hover:bg-slate-100',
        )}
        style={{ paddingLeft: 6 + depth * 14 }}
        draggable={canMove}
        onDragStart={(e) => {
          e.stopPropagation();
          setDrag(layer.id);
        }}
        onDragOver={(e) => {
          if (canMove && drag && drag !== layer.id) e.preventDefault();
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (canMove && drag && drag !== layer.id)
            props.onReorder(drag, layer.id);
          setDrag(null);
        }}
        onClick={(e) => props.onSelect(layer.id, e)}
      >
        <button
          aria-label={open ? 'Collapse layer' : 'Expand layer'}
          onClick={(e) => {
            e.stopPropagation();
            setOpen((v) => !v);
          }}
          className={cn(
            'grid h-5 w-5 place-items-center',
            !layer.children.length && 'invisible',
          )}
        >
          {open ? (
            <ChevronDown className="h-3 w-3" />
          ) : (
            <ChevronRight className="h-3 w-3" />
          )}
        </button>
        <GripVertical
          className={cn(
            'h-3.5 w-3.5',
            canMove ? 'cursor-grab opacity-40' : 'opacity-0',
          )}
        />
        <Icon className="h-3.5 w-3.5 shrink-0 opacity-70" />
        <span className="min-w-0 flex-1 truncate">{layer.label}</span>
        <button
          aria-label={props.locked[layer.id] ? 'Unlock layer' : 'Lock layer'}
          title={props.locked[layer.id] ? 'Unlock' : 'Lock'}
          onClick={(e) => {
            e.stopPropagation();
            props.onToggleLock(layer.id);
          }}
          className="opacity-0 group-hover:opacity-100 disabled:opacity-100"
        >
          {props.locked[layer.id] ? (
            <Lock className="h-3 w-3" />
          ) : (
            <Unlock className="h-3 w-3" />
          )}
        </button>
        <button
          aria-label={
            props.visible[layer.id] === false ? 'Show layer' : 'Hide layer'
          }
          title={props.visible[layer.id] === false ? 'Show' : 'Hide'}
          onClick={(e) => {
            e.stopPropagation();
            props.onToggleVisible(layer.id);
          }}
          className="opacity-0 group-hover:opacity-100 disabled:opacity-100"
        >
          {props.visible[layer.id] === false ? (
            <EyeOff className="h-3 w-3" />
          ) : (
            <Eye className="h-3 w-3" />
          )}
        </button>
      </div>
      {open &&
        layer.children.map((child) => (
          <Row
            key={child.id}
            layer={child}
            depth={depth + 1}
            props={props}
            drag={drag}
            setDrag={setDrag}
          />
        ))}
    </div>
  );
}
export function LayersPanel(props: Props) {
  const [drag, setDrag] = useState<string | null>(null);
  return (
    <div className="mt-3 max-h-[460px] space-y-0.5 overflow-auto pr-1">
      {props.layers.map((layer) => (
        <Row
          key={layer.id}
          layer={layer}
          depth={0}
          props={props}
          drag={drag}
          setDrag={setDrag}
        />
      ))}
      {!props.layers.length && (
        <p className="px-2 py-3 text-xs text-slate-400">
          No layers on this screen.
        </p>
      )}
    </div>
  );
}
