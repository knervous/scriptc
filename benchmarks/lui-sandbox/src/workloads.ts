// The workloads every lane draws: plain stores, a deterministic random source, and a step that changes them. A lane
// subscribes to a store and draws its snapshot; the harness steps the store and compares the lanes' DOM.
//
// - hotbar: 12 slots; each step advances a 100 ms clock and fires one slot's cooldown, so cooling slots count down
//   (text changes every step, a class flips when one is ready). A small surface whose text changes on every tick.
// - chat: a keyed log capped at 200 lines; each step appends three and drops the oldest past the cap. A growing,
//   scrolling list.
// - panels: 40 independent panels, each its own program or component; each step changes four of them. Many small
//   surfaces where most do nothing (what a dirty-program queue is for).
//
// Written to compile too: the compiled builds (bench/build-wasm.mjs) take this file as it is.

/**
 * A small deterministic generator (xorshift32), so every lane sees the same data. Not a power-of-two LCG: its low
 * bits cycle, so `% 40` would touch only a few of the forty panels and the hotbar's cooldowns would fall on a few slots.
 */
export class Random {
  private seed: number;
  constructor(seed: number) {
    this.seed = seed;
  }
  next(n: number): number {
    this.seed ^= this.seed << 13;
    this.seed ^= this.seed >>> 17;
    this.seed ^= this.seed << 5;
    return (this.seed >>> 0) % n;
  }
}

/** A listener (a class: the compiled build's Set holds objects, not bare functions). */
class Listener {
  constructor(readonly run: () => void) {}
}

/** A value that changes, and who listens. */
export class Store<S> {
  private readonly listeners = new Set<Listener>();
  constructor(private current: S) {}
  get snapshot(): S {
    return this.current;
  }
  set(next: S): void {
    this.current = next;
    for (const l of this.listeners) l.run();
  }
  subscribe(listener: () => void): () => void {
    const entry = new Listener(listener);
    this.listeners.add(entry);
    return () => {
      this.listeners.delete(entry);
    };
  }
}

// ---- hotbar ----------------------------------------------------------------

export interface Slot {
  readonly id: number;
  readonly label: string;
  readonly readyAt: number;
}
export interface Hotbar {
  readonly now: number;
  readonly slots: readonly Slot[];
}

const LABELS = ['Save', 'Undo', 'Redo', 'Copy', 'Paste', 'Find', 'Share', 'Print', 'Zoom', 'Sync', 'Pin', 'Help'];

export function hotbarStore(): { store: Store<Hotbar>; step: () => void } {
  const random = new Random(11);
  const store = new Store<Hotbar>({ now: 0, slots: LABELS.map((label, id) => ({ id, label, readyAt: 0 })) });
  const step = (): void => {
    const s = store.snapshot;
    const now = s.now + 100;
    const fire = random.next(LABELS.length);
    store.set({ now, slots: s.slots.map((slot) => (slot.id === fire && slot.readyAt <= now ? { ...slot, readyAt: now + 1500 + random.next(6000) } : slot)) });
  };
  return { store, step };
}

/** What a slot shows: the seconds left to one decimal, or nothing when ready. */
export const cooldownText = (slot: Slot, now: number): string => (slot.readyAt > now ? ((slot.readyAt - now) / 1000).toFixed(1) : '');

// ---- chat ------------------------------------------------------------------

export interface Line {
  readonly id: number;
  readonly kind: string;
  readonly text: string;
}
export interface Chat {
  readonly lines: readonly Line[];
}

const KINDS = ['say', 'tell', 'event', 'alert', 'system'];
const WORDS = ['the', 'team', 'meeting', 'notes', 'draft', 'review', 'sent', 'you', 'for', 'three', 'points', 'of', 'feedback', 'lunch', 'soon'];
export const CHAT_CAP = 200;

export function chatStore(): { store: Store<Chat>; step: () => void } {
  const random = new Random(23);
  let nextId = 0;
  const line = (): Line => {
    const words: string[] = [];
    const n = 4 + random.next(9);
    for (let i = 0; i < n; i++) words.push(WORDS[random.next(WORDS.length)]!);
    return { id: nextId++, kind: KINDS[random.next(KINDS.length)]!, text: words.join(' ') };
  };
  const store = new Store<Chat>({ lines: Array.from({ length: 120 }, line) });
  const step = (): void => {
    const lines = [...store.snapshot.lines, line(), line(), line()];
    store.set({ lines: lines.length > CHAT_CAP ? lines.slice(lines.length - CHAT_CAP) : lines });
  };
  return { store, step };
}

// ---- panels ----------------------------------------------------------------

export const PANELS = 40;
export interface Panels {
  /** One value per panel; a panel redraws when its own changes. */
  readonly values: readonly number[];
}

export function panelsStore(): { store: Store<Panels>; step: () => void } {
  const random = new Random(37);
  const store = new Store<Panels>({ values: Array.from({ length: PANELS }, (_, i) => i * 3) });
  const step = (): void => {
    const values = [...store.snapshot.values];
    for (let k = 0; k < 4; k++) {
      const i = random.next(PANELS);
      values[i] = values[i]! + 1 + random.next(9);
    }
    store.set({ values });
  };
  return { store, step };
}

export type WorkloadName = 'hotbar' | 'chat' | 'panels';
export const WORKLOADS: readonly WorkloadName[] = ['hotbar', 'chat', 'panels'];
