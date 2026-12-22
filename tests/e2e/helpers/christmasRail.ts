import type { Locator, Page } from "@playwright/test";
import {
  CHRISTMAS_E2E_CROWN_HEIGHT,
  CHRISTMAS_E2E_RAIL_NAME,
  CHRISTMAS_E2E_SKIRT_TIER_HEIGHT,
  CHRISTMAS_E2E_TREE_NAMES,
  CHRISTMAS_E2E_TRUNK_HEIGHT,
} from "../fixtures/christmasRailFixtures";

/** MFW-174 e2e helpers: the rail of the Christmas navigator, and what each drawn frame showed of the tree. No src/ imports. */

export const rail = (page: Page): Locator => page.getByRole("slider", { name: CHRISTMAS_E2E_RAIL_NAME });
export const railFrame = (page: Page): Locator => page.getByTestId("band-gauge-thumb");

/** The pages of ornaments asked for, as zone numbers in order. */
export const askedZones = (requests: readonly string[]): number[] =>
  requests.flatMap((r) => {
    const zone = r.startsWith("/api/creations?") ? new URLSearchParams(r.slice(r.indexOf("?"))).get("zone") : null;
    return zone === null ? [] : [Number(zone)];
  });

interface ProbeObject {
  name: string;
  visible: boolean;
  parent: ProbeObject | null;
  count?: number;
  position: { y: number };
  instanceMatrix?: { array: ArrayLike<number> };
}
interface Vec3 {
  x: number;
  y: number;
  z: number;
  clone(): Vec3;
  set(x: number, y: number, z: number): Vec3;
  unproject(camera: unknown): Vec3;
}
interface ProbeWindow {
  __mfwProbe?: {
    renderer: { render(scene: unknown, camera: unknown): void } | null;
    scene: { traverse(visit: (o: ProbeObject) => void): void } | null;
  };
  __mfwRail?: DrawnFrame[];
}

export interface DrawnFrame {
  /** Height of the trunk's axis in the middle of the screen (world units). */
  readonly y: number;
  /** Heights on the trunk's axis, on screen and inside the tree, where no tier was drawn. */
  readonly bare: readonly number[];
}

/** From now on, notes each frame as it is drawn. Growing trees move the tiers: use it on a tree that does not grow. */
export async function watchDrawnFrames(page: Page, bandCount: number): Promise<void> {
  await page.evaluate(
    ({ names, crown, tier, trunk, n }) => {
      const w = window as unknown as ProbeWindow;
      const probe = w.__mfwProbe!;
      const renderer = probe.renderer!;
      const frames: DrawnFrame[] = (w.__mfwRail = []);
      const draw = renderer.render.bind(renderer);
      const treeTop = trunk + crown + (n - 1) * 3 * tier;
      renderer.render = (scene, camera) => {
        draw(scene, camera);
        const cam = camera as { position: Vec3 };
        /** Where the view ray at this height of the screen meets the trunk's axis. */
        const axisY = (ndcY: number) => {
          const a = cam.position.clone().set(0, ndcY, -1).unproject(camera);
          const b = cam.position.clone().set(0, ndcY, 1).unproject(camera);
          const [dx, dz] = [b.x - a.x, b.z - a.z];
          return a.y - ((a.x * dx + a.z * dz) / (dx * dx + dz * dz)) * (b.y - a.y);
        };
        const drawn: [number, number][] = [];
        (scene as NonNullable<NonNullable<ProbeWindow["__mfwProbe"]>["scene"]>).traverse((o) => {
          if (o.name === names.crown && o.visible) drawn.push([treeTop - crown, treeTop]);
          if (o.name !== names.skirt || !o.visible) return;
          for (let i = 0; i < (o.count ?? 0); i++) {
            const y = o.instanceMatrix!.array[i * 16 + 13];
            drawn.push([y, y + tier]);
          }
        });
        const bare: number[] = [];
        const [bottom, top] = [Math.max(axisY(-0.95), trunk + 0.05), Math.min(axisY(0.95), treeTop - 0.05)];
        for (let y = bottom; y <= top; y += tier / 4) {
          if (!drawn.some(([lo, hi]) => y >= lo - 0.01 && y <= hi + 0.01)) bare.push(Math.round(y * 100) / 100);
        }
        frames.push({ y: axisY(0), bare });
      };
    },
    {
      names: CHRISTMAS_E2E_TREE_NAMES,
      crown: CHRISTMAS_E2E_CROWN_HEIGHT,
      tier: CHRISTMAS_E2E_SKIRT_TIER_HEIGHT,
      trunk: CHRISTMAS_E2E_TRUNK_HEIGHT,
      n: bandCount,
    },
  );
}

export const drawnFrames = (page: Page): Promise<DrawnFrame[]> =>
  page.evaluate(() => (window as unknown as ProbeWindow).__mfwRail ?? []);

/** Lets the page draw: two animation frames. */
export const nextFrames = (page: Page): Promise<void> =>
  page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
