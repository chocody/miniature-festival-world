import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CHRISTMAS_LIGHT_PRESETS } from "@/config/events/christmas.look.config";
import { LIGHT_PRESET_IDS, LIGHT_PRESETS, type SceneLightPresetSpec } from "@/config/look.config";
import { SceneLightRig } from "./SceneLightRig";

afterEach(() => cleanup());

function expectRig(container: HTMLElement, p: SceneLightPresetSpec) {
  expect(container.querySelector("color")).toHaveAttribute("args", p.background);
  const hemi = container.querySelector("hemisphereLight")!;
  expect(hemi).toHaveAttribute("color", p.hemisphere.skyColor);
  expect(hemi).toHaveAttribute("groundColor", p.hemisphere.groundColor);
  expect(hemi).toHaveAttribute("intensity", String(p.hemisphere.intensity));
  const ambient = container.querySelector("ambientLight")!;
  expect(ambient).toHaveAttribute("color", p.ambient.color);
  expect(ambient).toHaveAttribute("intensity", String(p.ambient.intensity));
  const key = container.querySelector("directionalLight")!;
  expect(key).toHaveAttribute("color", p.key.color);
  expect(key).toHaveAttribute("intensity", String(p.key.intensity));
  expect(key).toHaveAttribute("position", p.key.position.join(","));
}

describe("SceneLightRig presets (MFW-102)", () => {
  it.each(LIGHT_PRESET_IDS)("LR1 %s: no presets = the river's LIGHT_PRESETS", (id) => {
    const { container } = render(<SceneLightRig preset={id} shadows shadowMapSizePx={512} />);
    expectRig(container, LIGHT_PRESETS[id]);
  });

  it.each(LIGHT_PRESET_IDS)("LR2 %s: presets={CHRISTMAS_LIGHT_PRESETS} lights from the Christmas preset", (id) => {
    const { container } = render(<SceneLightRig preset={id} shadows shadowMapSizePx={512} presets={CHRISTMAS_LIGHT_PRESETS} />);
    expectRig(container, CHRISTMAS_LIGHT_PRESETS[id]);
  });
});
