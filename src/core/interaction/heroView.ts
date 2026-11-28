import {
  getPinchZoomFactor,
  getRotationAfterDrag,
  getRotationAfterStep,
  getZoomFactorAfterStep,
  type CustomizeViewControl,
  type ViewStepDirection,
} from "./index";

/** View of a customizer hero: yaw (radians) and zoom factor (MFW-106). */
export interface HeroViewState {
  yaw: number;
  zoom: number;
}

export const HERO_VIEW_REST: Readonly<HeroViewState> = Object.freeze({ yaw: 0, zoom: 1 });

export interface HeroViewControl extends CustomizeViewControl {
  /** The same object for the life of the control (mutated in place: no allocation per move). */
  readonly state: Readonly<HeroViewState>;
  drag(deltaX: number): void;
  pinch(scale: number): void;
  reset(): void;
  subscribe(listener: (state: Readonly<HeroViewState>) => void): () => void;
}

export function createHeroViewControl(): HeroViewControl {
  const state: HeroViewState = { yaw: HERO_VIEW_REST.yaw, zoom: HERO_VIEW_REST.zoom };
  const listeners = new Set<(s: Readonly<HeroViewState>) => void>();
  const set = (yaw: number, zoom: number) => {
    if (yaw === state.yaw && zoom === state.zoom) return;
    state.yaw = yaw;
    state.zoom = zoom;
    for (const listener of listeners) listener(state);
  };
  return {
    state,
    rotate: (d: ViewStepDirection) => set(getRotationAfterStep(state.yaw, d), state.zoom),
    zoom: (d: ViewStepDirection) => set(state.yaw, getZoomFactorAfterStep(state.zoom, d)),
    drag: (deltaX) => set(getRotationAfterDrag(state.yaw, deltaX), state.zoom),
    pinch: (scale) => set(state.yaw, getPinchZoomFactor(state.zoom, scale)),
    reset: () => set(HERO_VIEW_REST.yaw, HERO_VIEW_REST.zoom),
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
