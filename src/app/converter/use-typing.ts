import { useEffect, useState, type RefObject } from 'react';

/** The bars of a browser come and go too, but every keyboard on a screen is taller. */
const KEYBOARD = 130;

/** Whether a field in this area is being typed in with the keyboard on the screen. */
export function useTyping(area: RefObject<HTMLElement | null>): boolean {
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    const view = window.visualViewport;
    let width = 0;
    let tallest = 0;

    const check = () => {
      // Some browsers shrink the page for the keyboard, and others put it over the page. In both,
      // much less of the page can be seen than before.
      const visible = view === null ? root.clientHeight : view.height * view.scale;
      if (root.clientWidth !== width) tallest = 0;
      width = root.clientWidth;
      tallest = Math.max(tallest, root.clientHeight, visible);
      const field = document.activeElement;
      setTyping(
        visible < tallest - KEYBOARD &&
          field?.matches('input[type="number"]') === true &&
          area.current?.contains(field) === true,
      );
    };

    // Not before a field is chosen: a keyboard only comes after that, and measuring as the settings
    // appear would make the browser lay out the page twice.
    document.addEventListener('focusin', check);
    document.addEventListener('focusout', check);
    (view ?? window).addEventListener('resize', check);
    return () => {
      document.removeEventListener('focusin', check);
      document.removeEventListener('focusout', check);
      (view ?? window).removeEventListener('resize', check);
    };
  }, [area]);

  return typing;
}
