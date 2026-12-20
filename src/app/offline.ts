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

export const useOffline = create<Offline>()((set) => {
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
  });
  return {
    ready: false,
    updateWaiting: false,
    update: () => {
      void activateUpdate();
    },
  };
});
