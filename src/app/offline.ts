import { registerSW } from 'virtual:pwa-register';
import { create } from 'zustand';

interface Offline {
  /** The whole app is saved on this device. */
  ready: boolean;
  /** A newer version is downloaded and waiting. */
  updateWaiting: boolean;
  /** Switches to the waiting version, which reloads the page. */
  update: () => void;
}

/** Set by public/recover.js once there is something here that a reload could lose. */
const inUse = () => document.documentElement.dataset['inUse'] !== undefined;

export const useOffline = create<Offline>()((set) => {
  let asked = false;
  let switched = false;
  const activateUpdate = registerSW({
    onRegisteredSW: (_, registration) => {
      if (registration?.active) set({ ready: true });
    },
    onOfflineReady: () => {
      set({ ready: true });
    },
    onNeedRefresh: () => {
      set({ updateWaiting: true });
    },
    // Every open tab switches when one of them updates. A tab with work in it keeps its page, and
    // its Reload button, until the person there is ready.
    onNeedReload: () => {
      switched = true;
      if (asked || !inUse()) location.reload();
    },
  });
  return {
    ready: false,
    updateWaiting: false,
    update: () => {
      asked = true;
      if (switched) location.reload();
      else void activateUpdate();
    },
  };
});
