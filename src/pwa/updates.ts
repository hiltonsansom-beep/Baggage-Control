// New versions of the app (SPEC.md, "Storage, offline and updates" and
// "Export, import and updates in phase 7"). When a new version is waiting, the
// banner offers to reload. The app never reloads without the user tapping it.
// A check for a new version is made at launch and whenever the app returns to
// the foreground.
//
// The service worker library and the page are passed in, so this can be tested
// without a browser. main.tsx starts it with the real ones.
import type { RegisterSWOptions } from 'vite-plugin-pwa/types';

export interface UpdateDeps {
  /** `registerSW` from vite-plugin-pwa ('virtual:pwa-register'). Returns the function that switches to the waiting version. */
  registerSW: (options: RegisterSWOptions) => (reloadPage?: boolean) => Promise<void>;
  /** Reloads the page. Only ever called after the user taps Reload. */
  reload: () => void;
  /** Where `visibilitychange` events come from: the document. */
  page: Pick<EventTarget, 'addEventListener'> & { readonly visibilityState: DocumentVisibilityState };
}

export interface Updates {
  /** True once a new version is waiting. */
  isWaiting: () => boolean;
  /** For React's useSyncExternalStore. Returns the unsubscribe function. */
  subscribe: (listener: () => void) => () => void;
  /** The banner's Reload button. */
  reloadNow: () => void;
}

export function startUpdates({ registerSW, reload, page }: UpdateDeps): Updates {
  let waiting = false;
  let tapped = false;
  let registration: ServiceWorkerRegistration | undefined;
  const listeners = new Set<() => void>();

  const showBanner = () => {
    if (waiting) return;
    waiting = true;
    for (const listener of listeners) listener();
  };

  const switchToWaiting = registerSW({
    immediate: true,
    onNeedRefresh: showBanner,
    // The new version has taken control. Without a tap here (for example, if
    // another window of the app switched to it), keep offering the banner
    // rather than reload by surprise.
    onNeedReload: () => (tapped ? reload() : showBanner()),
    onRegisteredSW: (_url, reg) => {
      registration = reg;
    },
  });

  // Phones often keep the app open in the background for days, so check again
  // whenever it comes back to the foreground, not only at launch.
  page.addEventListener('visibilitychange', () => {
    if (page.visibilityState !== 'visible' || !registration) return;
    // Offline the check fails; the next return to the foreground tries again.
    registration.update().catch(() => undefined);
  });

  return {
    isWaiting: () => waiting,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    reloadNow() {
      tapped = true;
      // With a version still waiting, switch to it: once it takes control, onNeedReload reloads.
      // If it has already taken control, there is nothing to switch, so reload straight away.
      if (registration?.waiting) void switchToWaiting();
      else reload();
    },
  };
}
