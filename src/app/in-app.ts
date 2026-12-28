import { create } from 'zustand';

/**
 * Whether this is the small browser inside another app, such as LinkedIn, Instagram or WhatsApp,
 * where downloads may do nothing. It only looks at what the browser says about itself, on the device.
 */
export function isInApp(userAgent: string): boolean {
  if (/LinkedInApp|Instagram|WhatsApp/i.test(userAgent)) return true;
  // WhatsApp and others often don't give their name. Android marks a page inside any app with "wv".
  return /Android.*; wv\)/.test(userAgent);
}

/** Read once: it can't change while the page is open. */
export const IN_APP = isInApp(navigator.userAgent);

interface Note {
  closed: boolean;
  close: () => void;
}

/** In memory only, like everything but the theme, so the message is back after a reload. */
export const useNote = create<Note>((set) => ({
  closed: false,
  close: () => {
    set({ closed: true });
  },
}));
