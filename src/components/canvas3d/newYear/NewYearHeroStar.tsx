"use client";

import { useThree } from "@react-three/fiber";
import { useLayoutEffect, useState, type JSX } from "react";
import { Group } from "three";
import { StarAssetsProvider } from "@/components/models/newYear/StarAssetsProvider";
import { StarModel } from "@/components/models/newYear/StarModel";
import type { StarDesignLoad } from "@/components/models/newYear/starDesignLoader";
import { NEW_YEAR_HERO } from "@/config/events/newYear.hero.config";
import { NEW_YEAR_HERO_ANCHOR } from "@/config/events/newYear.scene.config";
import type { StarDesignId } from "@/config/starDesigns.config";
import type { HeroViewControl } from "@/core/interaction/heroView";
import { applyHeroPose } from "../heroPose";
import { NEW_YEAR_HERO_OBJECT_NAME } from "./newYearHero";

export interface NewYearHeroStarProps {
  readonly design: StarDesignId;
  readonly control: HeroViewControl;
  /** Test seam, forwarded to the provider. */
  readonly loadDesign?: StarDesignLoad;
  /** Test seam; default: one Group per mount. */
  readonly group?: Group;
}

/**
 * MFW-140: the customizer hero (CUSTOMIZE only): the chosen star at full LOD, rotated and scaled by the hero view control. MFW-135:
 * it sits at NEW_YEAR_HERO_ANCHOR, above and in front of the "2027". Nothing animates (rotate and zoom are instant, so there is no reduced-motion branch); the frame loop is on demand and
 * redraws only on a gesture. The provider owns the geometry / material and disposes them on unmount.
 */
export function NewYearHeroStar({ design, control, loadDesign, group: groupProp }: NewYearHeroStarProps): JSX.Element {
  const [ownGroup] = useState(() => new Group());
  const group = groupProp ?? ownGroup;
  const invalidate = useThree((s) => s.invalidate);

  useLayoutEffect(() => {
    group.position.set(NEW_YEAR_HERO_ANCHOR[0], NEW_YEAR_HERO_ANCHOR[1], NEW_YEAR_HERO_ANCHOR[2]);
    invalidate();
  }, [group, invalidate]);

  useLayoutEffect(() => {
    control.reset();
    applyHeroPose(group, control.state, NEW_YEAR_HERO.baseScale);
    invalidate();
    return control.subscribe((state) => {
      applyHeroPose(group, state, NEW_YEAR_HERO.baseScale);
      invalidate();
    });
  }, [group, control, invalidate]);

  return (
    <StarAssetsProvider loadDesign={loadDesign}>
      <primitive object={group} name={NEW_YEAR_HERO_OBJECT_NAME}>
        <StarModel design={design} />
      </primitive>
    </StarAssetsProvider>
  );
}
