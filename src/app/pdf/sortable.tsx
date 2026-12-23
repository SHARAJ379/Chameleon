import { closestCenter, DndContext, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { arrayMove, rectSortingStrategy, SortableContext, useSortable } from '@dnd-kit/sortable';
import { GripVertical } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/lib/cn.ts';
import { announce } from '@/ui/announce.tsx';
import { targetOf } from './reorder.ts';

interface SortableProps<T> {
  items: T[];
  onReorder: (items: T[]) => void;
  label: (item: T) => string;
  className: string;
  children: (item: T, handle: ReactNode, index: number) => ReactNode;
}

/** A list that reorders by dragging, or from the keyboard: Space, arrows, Space. */
export function Sortable<T extends { id: string }>({
  items,
  onReorder,
  label,
  className,
  children,
}: SortableProps<T>) {
  const sensors = useSensors(useSensor(PointerSensor));
  const list = useRef<HTMLOListElement>(null);
  const [lifted, setLifted] = useState<{ id: string; before: string[] } | null>(null);

  // Moving an item in the page can take the focus away from its handle.
  useLayoutEffect(() => {
    if (lifted === null) return;
    const handle = list.current?.querySelector<HTMLElement>('[data-lifted]');
    handle?.focus({ preventScroll: true });
    handle?.closest('li')?.scrollIntoView({ block: 'nearest' });
  }, [lifted, items]);

  /*
   * The library's own keyboard support works out places from how far the page has scrolled. A scroll
   * that is still under way then drops the item in the wrong place. This only counts places.
   */
  const onKey = (event: KeyboardEvent, item: T, index: number) => {
    const place = (at: number) => `${String(at + 1)} of ${String(items.length)}`;
    const held = lifted?.id === item.id ? lifted : null;
    if (event.code === 'Space' || event.code === 'Enter') {
      event.preventDefault();
      if (event.repeat) return;
      setLifted(held === null ? { id: item.id, before: items.map(({ id }) => id) } : null);
      announce(`${label(item)} ${held === null ? 'picked up' : 'dropped'}, ${place(index)}`);
    } else if (held !== null && event.code === 'Escape') {
      event.preventDefault();
      setLifted(null);
      const { before } = held;
      onReorder([...items].sort((a, b) => before.indexOf(a.id) - before.indexOf(b.id)));
      announce(`${label(item)} put back`);
    } else if (held !== null && event.code.startsWith('Arrow')) {
      event.preventDefault();
      const tops = [...(list.current?.children ?? [])].map((row) => (row as HTMLElement).offsetTop);
      const columns = tops.filter((top) => top === tops[0]).length;
      const to = targetOf(event.code, index, items.length, columns);
      if (to === index) return;
      onReorder(arrayMove(items, index, to));
      announce(`${label(item)} moved, ${place(to)}`);
    }
  };
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={({ active, over }) => {
        if (over === null || active.id === over.id) return;
        const from = items.findIndex((item) => item.id === active.id);
        const to = items.findIndex((item) => item.id === over.id);
        onReorder(arrayMove(items, from, to));
      }}
    >
      <SortableContext items={items} strategy={rectSortingStrategy}>
        <ol ref={list} className={className}>
          {items.map((item, index) => (
            <Item
              key={item.id}
              id={item.id}
              label={label(item)}
              lifted={lifted?.id === item.id}
              onKey={(event) => {
                onKey(event, item, index);
              }}
              onLeave={() => {
                setLifted(null);
              }}
            >
              {(handle) => children(item, handle, index)}
            </Item>
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

function Item({
  id,
  label,
  lifted,
  onKey,
  onLeave,
  children,
}: {
  id: string;
  label: string;
  /** Picked up from the keyboard. */
  lifted: boolean;
  onKey: (event: KeyboardEvent) => void;
  onLeave: () => void;
  children: (handle: ReactNode) => ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
  });
  const style = {
    transform: transform ? `translate(${String(transform.x)}px, ${String(transform.y)}px)` : '',
    transition: transition ?? '',
  };
  return (
    <li
      ref={setNodeRef}
      style={style}
      aria-label={label}
      className={cn(isDragging && 'z-10', lifted && 'leaf-sm outline-3 outline-skin-ink')}
    >
      {children(
        <button
          type="button"
          className="focus-ring leaf-sm flex size-11 shrink-0 cursor-grab touch-none items-center justify-center hover:bg-muted"
          {...attributes}
          {...listeners}
          aria-pressed={lifted}
          data-lifted={lifted || undefined}
          onKeyDown={onKey}
          onBlur={(event) => {
            // Only when something else is chosen, and not when the item is moved in the page.
            if (lifted && event.relatedTarget !== null) onLeave();
          }}
          aria-label={`Move ${label}`}
        >
          <GripVertical className="size-5" aria-hidden="true" />
        </button>,
      )}
    </li>
  );
}
