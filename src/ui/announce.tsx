import { useEffect, useState } from 'react';
import { create } from 'zustand';

interface AnnounceState {
  message: string;
  /** Changes on every call, so the same words said twice are read twice. */
  count: number;
  say: (message: string) => void;
}

const useAnnounce = create<AnnounceState>((set) => ({
  message: '',
  count: 0,
  say: (message) => {
    set((state) => ({ message, count: state.count + 1 }));
  },
}));

/** Tells screen readers about a change that has no text of its own, such as "Done". */
export function announce(message: string): void {
  useAnnounce.getState().say(message);
}

/** The one polite live region for such messages. It sits in the layout. */
export function Announcer() {
  const message = useAnnounce((state) => state.message);
  return (
    <p role="status" aria-live="polite" className="sr-only">
      {message}
    </p>
  );
}

/** A flag that turns on for a moment, for a button's success state. */
export function useFlash(ms = 1400): [on: boolean, flash: (message?: string) => void] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => {
      setOn(false);
    }, ms);
    return () => {
      clearTimeout(timer);
    };
  }, [on, ms]);
  return [
    on,
    (message) => {
      setOn(true);
      if (message !== undefined) announce(message);
    },
  ];
}
