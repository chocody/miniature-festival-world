import type { Page } from "@playwright/test";
import { CHRISTMAS_E2E_GUIDING_STAR_NAME } from "../fixtures/christmasGuidingStarFixtures";

/** MFW-170 e2e helper: what the guiding star's mesh draws. Test only; never imports src/. */

interface ProbeVector {
  set(x: number, y: number, z: number): ProbeVector;
  applyMatrix4(m: unknown): ProbeVector;
  project(camera: unknown): ProbeVector;
  x: number;
  y: number;
}
interface ProbeObject {
  name: string;
  visible: boolean;
  matrixWorld: unknown;
  geometry?: { instanceCount?: number; attributes: Record<string, { array: ArrayLike<number> }> };
}
interface ProbeWindow {
  __mfwProbe?: {
    scene: { traverse(visit: (o: ProbeObject) => void): void } | null;
    camera: { position: { clone(): ProbeVector } } | null;
  };
}

export interface GuidingStarProbe {
  readonly visible: boolean;
  /** Quads drawn: the sparkles, then the star while it leads. */
  readonly quads: number;
  /** The last quad's point (the star, while it leads): client px. */
  readonly x: number;
  readonly y: number;
  /** That point is on the canvas, and the canvas is the topmost element there (no HUD over it). */
  readonly clear: boolean;
}

export function readGuidingStar(page: Page): Promise<GuidingStarProbe | null> {
  return page.evaluate((name) => {
    const probe = (window as unknown as ProbeWindow).__mfwProbe;
    const canvas = document.querySelector("canvas");
    if (!probe?.scene || !probe.camera || !canvas) return null;
    let mesh: ProbeObject | null = null;
    probe.scene.traverse((o) => {
      if (o.name === name) mesh = o;
    });
    const found = mesh as ProbeObject | null;
    if (!found?.geometry) return null;
    const quads = found.geometry.instanceCount ?? 0;
    const at = 3 * Math.max(0, quads - 1);
    const centre = found.geometry.attributes.aCentre.array;
    const p = probe.camera.position.clone().set(centre[at], centre[at + 1], centre[at + 2]).applyMatrix4(found.matrixWorld).project(probe.camera);
    const rect = canvas.getBoundingClientRect();
    const x = rect.left + ((p.x + 1) / 2) * rect.width;
    const y = rect.top + ((1 - p.y) / 2) * rect.height;
    return { visible: found.visible, quads, x, y, clear: document.elementFromPoint(x, y) === canvas };
  }, CHRISTMAS_E2E_GUIDING_STAR_NAME);
}
