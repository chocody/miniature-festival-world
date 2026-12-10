"use client";

import { useThree } from "@react-three/fiber";
import { useLayoutEffect, useState, type JSX } from "react";
import { Group } from "three";
import { OrnamentAssetsProvider } from "@/components/models/christmas/OrnamentAssetsProvider";
import { OrnamentModel } from "@/components/models/christmas/OrnamentModel";
import type { OrnamentDesignLoad } from "@/components/models/christmas/ornamentDesignLoader";
import { CHRISTMAS_HERO } from "@/config/events/christmas.hero.config";
import type { OrnamentDesignId } from "@/config/ornamentDesigns.config";
import type { HeroViewControl } from "@/core/interaction/heroView";
import { applyHeroPose } from "../heroPose";
import { christmasHeroPosition, CHRISTMAS_HERO_OBJECT_NAME } from "./christmasHero";

export interface ChristmasHeroOrnamentProps {
  readonly design: OrnamentDesignId;
  readonly focusY: number;
  readonly control: HeroViewControl;
  /** Test seam, forwarded to the provider. */
  readonly loadDesign?: OrnamentDesignLoad;
  /** Test seam; default: one Group per mount. */
  readonly group?: Group;
}

/**
 * MFW-106: the customizer hero (CUSTOMIZE only): the chosen ornament at full LOD in front of the tree, rotated and scaled by the
 * hero view control. Nothing animates (rotate and zoom are instant, so there is no reduced-motion branch); the frame loop is on
 * demand and redraws only on a gesture. The provider owns the geometry / material and disposes them on unmount.
 */
export function ChristmasHeroOrnament({ design, focusY, control, loadDesign, group: groupProp }: ChristmasHeroOrnamentProps): JSX.Element {
  const [ownGroup] = useState(() => new Group());
  const group = groupProp ?? ownGroup;
  const invalidate = useThree((s) => s.invalidate);

  useLayoutEffect(() => {
    const [x, y, z] = christmasHeroPosition(focusY);
    group.position.set(x, y, z);
    invalidate();
  }, [group, focusY, invalidate]);

  useLayoutEffect(() => {
    control.reset();
    applyHeroPose(group, control.state, CHRISTMAS_HERO.baseScale);
    invalidate();
    return control.subscribe((state) => {
      applyHeroPose(group, state, CHRISTMAS_HERO.baseScale);
      invalidate();
    });
  }, [group, control, invalidate]);

  return (
    <OrnamentAssetsProvider loadDesign={loadDesign}>
      <primitive object={group} name={CHRISTMAS_HERO_OBJECT_NAME}>
        <OrnamentModel design={design} />
      </primitive>
    </OrnamentAssetsProvider>
  );
}
