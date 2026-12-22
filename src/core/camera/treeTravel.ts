import type { TreeBandMetrics } from "./treeRig";

/*
 * MFW-174 (backlog 16.50): how the navigator's rail (main chunk) and the tree scene (its own lazy chunk) meet. The scene registers itself
 * while the visitor may travel; without a scene there is no rail. Three-free, render-only state, never persisted (invariant A).
 */

/** What the camera shows, as depths below the top of tier 0. Rewritten in place: read it, never keep it. */
export interface TreeTravelView {
  /** The middle of the scene. */
  readonly depth: number;
  /** The upper and lower edge of what is visible (above the step panel). They may lie past the ends of the tree. */
  readonly top: number;
  readonly bottom: number;
  /** The band the camera is at or going to. */
  readonly band: number;
}

export interface TreeTravel {
  readonly metrics: TreeBandMetrics;
  readonly view: TreeTravelView;
  /** The depth the camera is at or flying to. */
  destination(): number;
  /** Called after each frame that changed the view, never through React. */
  subscribe(listener: () => void): () => void;
  /** Puts the camera at a depth, or flies it there. The world waits: no band is asked for until `release`. */
  hold(depth: number, fly: boolean): void;
  /** The camera stays (or lands) where it is, and that band loads. A no-op without a hold. */
  release(): void;
  /** A flight to a depth; only the band there loads. */
  flyTo(depth: number): void;
}

export interface TreeTravelViewState {
  readonly view: { -readonly [K in keyof TreeTravelView]: TreeTravelView[K] };
  readonly listeners: Set<() => void>;
}

export function createTreeTravelView(): TreeTravelViewState {
  return { view: { depth: Number.NaN, top: Number.NaN, bottom: Number.NaN, band: Number.NaN }, listeners: new Set() };
}

/** Per frame, allocation-free: the listeners hear only a view that changed. */
export function reportTreeTravelView(s: TreeTravelViewState, depth: number, top: number, bottom: number, band: number): void {
  const v = s.view;
  if (v.depth === depth && v.top === top && v.bottom === bottom && v.band === band) return;
  v.depth = depth;
  v.top = top;
  v.bottom = bottom;
  v.band = band;
  for (const listener of s.listeners) listener();
}

let current: TreeTravel | null = null;
const watchers = new Set<() => void>();

function setCurrent(next: TreeTravel | null): void {
  current = next;
  for (const w of watchers) w();
}

/** The returned unregister clears it only if it is still the same scene. */
export function registerTreeTravel(travel: TreeTravel): () => void {
  setCurrent(travel);
  return () => {
    if (current === travel) setCurrent(null);
  };
}
export const getTreeTravel = (): TreeTravel | null => current;
export function watchTreeTravel(watcher: () => void): () => void {
  watchers.add(watcher);
  return () => watchers.delete(watcher);
}
