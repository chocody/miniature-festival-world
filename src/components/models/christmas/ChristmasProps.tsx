"use client";

import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type JSX } from "react";
import { InstancedMesh } from "three";
import { applyInstanceTransforms } from "@/components/canvas3d/instancing";
import { CHRISTMAS_PROP_IDS, type ChristmasPropId } from "@/config/christmasPropModels.config";
import { CHRISTMAS_PROP_MODEL_EXTENTS, CHRISTMAS_VILLAGE_TIERS } from "@/config/events/christmas.village.config";
import { useDeviceStore } from "@/store/useDeviceStore";
import {
  christmasPropDraws,
  createChristmasPropAssets,
  loadChristmasProp,
  type ChristmasPropAssets,
  type ChristmasPropDraw,
} from "./christmasPropAssets";
import { CHRISTMAS_VILLAGE_OBJECT_NAMES } from "./christmasVillageLayout";

/*
 * MFW-105 (winter village): the owner's snowman (2 anchors) and gift pile (trunk-base anchor), one InstancedMesh per loaded prop. The
 * files load once the tier is decided and only while the village is shown; static (no useFrame), so reduced motion changes nothing.
 */

const PROP_OBJECT_NAMES: Readonly<Record<ChristmasPropId, string>> = Object.freeze({
  snowman_01: CHRISTMAS_VILLAGE_OBJECT_NAMES.snowmen,
  gift_pile_01: CHRISTMAS_VILLAGE_OBJECT_NAMES.giftPile,
});

function ChristmasPropMesh({ draw }: { readonly draw: ChristmasPropDraw }): JSX.Element {
  const ref = useRef<InstancedMesh | null>(null);
  const invalidate = useThree((s) => s.invalidate);
  const { prop, geometry, material, transforms } = draw;
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!(mesh instanceof InstancedMesh)) return; // the DOM test stub renders a plain element
    // The model's bbox centre is its origin: lift it by its half height so its base stands on the instance position.
    applyInstanceTransforms(mesh, transforms, { yOffset: CHRISTMAS_PROP_MODEL_EXTENTS[prop].halfHeight, yawOffsetRad: 0 });
    invalidate();
  }, [prop, geometry, material, transforms, invalidate]);
  return (
    <instancedMesh
      ref={ref}
      name={PROP_OBJECT_NAMES[draw.prop]}
      args={[draw.geometry, draw.material, draw.transforms.length]}
      castShadow={draw.castShadow}
      receiveShadow={draw.receiveShadow}
    />
  );
}

function ChristmasPropMeshes({
  assets,
  visible,
  shadows,
}: {
  readonly assets: ChristmasPropAssets;
  readonly visible: boolean;
  readonly shadows: boolean;
}): JSX.Element {
  const tier = useDeviceStore((s) => s.qualityTier);
  const profiled = useDeviceStore((s) => s.profiled);
  const { propLod } = CHRISTMAS_VILLAGE_TIERS[tier];
  useEffect(() => {
    if (!profiled || !visible) return;
    for (const prop of CHRISTMAS_PROP_IDS) assets.request(prop, propLod);
  }, [assets, profiled, visible, propLod]);
  // Re-renders after each load; the draws are re-read every render (two lookups; the meshes key on stable geometry / material).
  useSyncExternalStore(assets.subscribe, assets.getVersion, assets.getVersion);
  const draws = christmasPropDraws(assets, tier, shadows);
  return (
    <>
      {draws.map((d) => (
        <ChristmasPropMesh key={d.prop + d.geometry.uuid} draw={d} />
      ))}
    </>
  );
}

/**
 * Owns one ChristmasPropAssets per mount, created in an effect (the OrnamentAssetsProvider StrictMode pattern: the simulated
 * unmount disposes the first set, the re-run creates the kept one) and disposed on unmount.
 */
export function ChristmasProps({ visible, shadows }: { readonly visible: boolean; readonly shadows: boolean }): JSX.Element | null {
  const [assets, setAssets] = useState<ChristmasPropAssets | null>(null);
  useEffect(() => {
    const created = createChristmasPropAssets({ loadProp: loadChristmasProp });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the assets own GPU resources: created after commit so StrictMode's simulated unmount disposes only its own set (OrnamentAssetsProvider pattern)
    setAssets(created);
    return () => created.dispose();
  }, []);
  if (assets === null) return null;
  return <ChristmasPropMeshes assets={assets} visible={visible} shadows={shadows} />;
}
