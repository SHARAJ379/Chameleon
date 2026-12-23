import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import { useRef, type ComponentProps, type MouseEvent, type PointerEvent } from 'react';
import { cn } from '@/lib/cn.ts';

// Adapted from shadcn/ui (MIT): https://ui.shadcn.com/docs/components/button
const buttonVariants = cva(
  "btn leaf-sm focus-ring inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 font-semibold whitespace-nowrap select-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
  {
    variants: {
      variant: {
        primary: 'btn-primary',
        /** The same as primary; the name older code uses. */
        default: 'btn-primary',
        secondary: 'btn-secondary',
        ghost: 'btn-ghost',
        destructive: 'btn-destructive',
        /** For use on the format color. */
        ink: 'btn-ink',
      },
      size: {
        default: 'h-11 min-w-11 px-5',
        icon: 'size-11',
        lg: 'h-14 min-w-14 px-7 text-lg',
      },
    },
    defaultVariants: { variant: 'primary', size: 'default' },
  },
);

type ButtonProps = ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    /** Shows a small spinner in place of the label. The label stays in the page, so the name is steady. */
    loading?: boolean;
    /** Shows a check in place of the label. The caller decides when to switch it off again. */
    success?: boolean;
  };

/** Starts a ripple at the pointer, or at the middle for the keyboard. It removes itself when done. */
function ripple(button: HTMLButtonElement, x: number | null, y: number | null) {
  const layer = button.querySelector('.btn-ripples');
  if (layer === null) return;
  const box = button.getBoundingClientRect();
  const dot = document.createElement('span');
  dot.className = 'btn-ripple';
  dot.style.left = `${String(x === null ? box.width / 2 : x - box.left)}px`;
  dot.style.top = `${String(y === null ? box.height / 2 : y - box.top)}px`;
  dot.addEventListener('animationend', () => {
    dot.remove();
  });
  layer.append(dot);
}

export function Button({
  className,
  variant,
  size,
  asChild = false,
  loading = false,
  success = false,
  children,
  onPointerDown,
  onClick,
  disabled,
  ...props
}: ButtonProps) {
  const pointerHandled = useRef(false);

  if (asChild) {
    return (
      <Slot.Root className={cn(buttonVariants({ variant, size }), className)} {...props}>
        {children}
      </Slot.Root>
    );
  }

  const idle = !loading && disabled !== true;
  return (
    <button
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled}
      aria-busy={loading || undefined}
      data-success={success || undefined}
      onPointerDown={(event: PointerEvent<HTMLButtonElement>) => {
        onPointerDown?.(event);
        if (idle && event.button === 0) {
          pointerHandled.current = true;
          ripple(event.currentTarget, event.clientX, event.clientY);
        }
      }}
      onClick={(event: MouseEvent<HTMLButtonElement>) => {
        // A click with no pointer press before it came from the keyboard (or assistive tech).
        if (idle && !pointerHandled.current) ripple(event.currentTarget, null, null);
        pointerHandled.current = false;
        if (loading) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
      {...props}
    >
      <span className="btn-ripples" aria-hidden="true" />
      <span className="btn-body">
        <span className="btn-label">{children}</span>
        <span className="btn-state btn-spinner-slot" aria-hidden="true">
          <span className="btn-spinner" />
        </span>
        <span className="btn-state btn-check-slot" aria-hidden="true">
          <svg className="btn-check" viewBox="0 0 24 24">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>
      </span>
    </button>
  );
}
