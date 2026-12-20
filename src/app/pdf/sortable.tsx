import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { GripVertical } from 'lucide-react';
import type { ReactNode } from 'react';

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
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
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
        <ol className={className}>
          {items.map((item, index) => (
            <Item key={item.id} id={item.id} label={label(item)}>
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
  children,
}: {
  id: string;
  label: string;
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
    <li ref={setNodeRef} style={style} aria-label={label} className={isDragging ? 'z-10' : ''}>
      {children(
        <button
          type="button"
          className="focus-ring leaf-sm flex size-11 shrink-0 cursor-grab touch-none items-center justify-center hover:bg-muted"
          {...attributes}
          {...listeners}
          aria-label={`Move ${label}`}
        >
          <GripVertical className="size-5" aria-hidden="true" />
        </button>,
      )}
    </li>
  );
}
