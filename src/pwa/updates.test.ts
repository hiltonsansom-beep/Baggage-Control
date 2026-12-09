import { describe, expect, it, vi } from 'vitest';
import type { RegisterSWOptions } from 'vite-plugin-pwa/types';
import { startUpdates } from './updates';

/** A stand-in for the browser: the service worker library, the registration and the page. */
function setup({ waitingWorker = true, updateFails = false } = {}) {
  let options: RegisterSWOptions = {};
  const switchToWaiting = vi.fn(async () => undefined);
  const registerSW = vi.fn((given: RegisterSWOptions) => {
    options = given;
    return switchToWaiting;
  });
  const registration = {
    waiting: waitingWorker ? ({} as ServiceWorker) : null,
    update: vi.fn(() => (updateFails ? Promise.reject(new Error('offline')) : Promise.resolve())),
  } as unknown as ServiceWorkerRegistration;
  const events = new EventTarget();
  const page = {
    visibilityState: 'visible' as DocumentVisibilityState,
    addEventListener: events.addEventListener.bind(events),
  };
  const reload = vi.fn();
  const updates = startUpdates({ registerSW, reload, page });

  return {
    updates,
    reload,
    switchToWaiting,
    registerSW,
    registration,
    /** The library reports a new version waiting. */
    newVersionWaiting: () => options.onNeedRefresh?.(),
    /** The library reports the new version has taken control. */
    newVersionInControl: () => options.onNeedReload?.(),
    registered: () => options.onRegisteredSW?.('/Baggage-Control/sw.js', registration),
    /** The app goes to the background or comes back to the foreground. */
    becomes: (state: DocumentVisibilityState) => {
      page.visibilityState = state;
      events.dispatchEvent(new Event('visibilitychange'));
    },
  };
}

describe('update banner: showing it', () => {
  it('registers the service worker at launch, with no banner until a new version is waiting', () => {
    const s = setup();
    expect(s.registerSW).toHaveBeenCalledWith(expect.objectContaining({ immediate: true }));
    expect(s.updates.isWaiting()).toBe(false);
  });

  it('shows the banner when a new version is waiting, and tells the screen once', () => {
    const s = setup();
    const listener = vi.fn();
    s.updates.subscribe(listener);
    s.newVersionWaiting();
    s.newVersionWaiting();
    expect(s.updates.isWaiting()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('stops telling a screen that has unsubscribed', () => {
    const s = setup();
    const listener = vi.fn();
    const unsubscribe = s.updates.subscribe(listener);
    unsubscribe();
    s.newVersionWaiting();
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('update banner: never reloads without a tap', () => {
  it('a waiting version does not reload the app or switch to it', () => {
    const s = setup();
    s.registered();
    s.newVersionWaiting();
    expect(s.reload).not.toHaveBeenCalled();
    expect(s.switchToWaiting).not.toHaveBeenCalled();
  });

  it('even if the new version takes control some other way, the app keeps the banner instead of reloading', () => {
    const s = setup();
    s.registered();
    s.newVersionInControl();
    expect(s.reload).not.toHaveBeenCalled();
    expect(s.updates.isWaiting()).toBe(true);
  });

  it('tapping Reload switches to the waiting version, and reloads once it has taken control', () => {
    const s = setup();
    s.registered();
    s.newVersionWaiting();
    s.updates.reloadNow();
    expect(s.switchToWaiting).toHaveBeenCalledTimes(1);
    expect(s.reload).not.toHaveBeenCalled();
    s.newVersionInControl();
    expect(s.reload).toHaveBeenCalledTimes(1);
  });

  it('tapping Reload when the new version is already in control reloads straight away', () => {
    const s = setup({ waitingWorker: false });
    s.registered();
    s.newVersionInControl();
    s.updates.reloadNow();
    expect(s.switchToWaiting).not.toHaveBeenCalled();
    expect(s.reload).toHaveBeenCalledTimes(1);
  });
});

describe('update banner: checking for a new version when the app returns to the foreground', () => {
  it('checks each time the app comes back to the foreground, not when it goes to the background', () => {
    const s = setup();
    s.registered();
    s.becomes('hidden');
    expect(s.registration.update).not.toHaveBeenCalled();
    s.becomes('visible');
    expect(s.registration.update).toHaveBeenCalledTimes(1);
    s.becomes('hidden');
    s.becomes('visible');
    expect(s.registration.update).toHaveBeenCalledTimes(2);
  });

  it('does nothing before the service worker is registered', () => {
    const s = setup();
    expect(() => s.becomes('visible')).not.toThrow();
    expect(s.registration.update).not.toHaveBeenCalled();
  });

  it('ignores a check that fails, as it does offline', async () => {
    const s = setup({ updateFails: true });
    s.registered();
    s.becomes('visible');
    await Promise.resolve();
    expect(s.registration.update).toHaveBeenCalledTimes(1);
    expect(s.updates.isWaiting()).toBe(false);
  });
});
