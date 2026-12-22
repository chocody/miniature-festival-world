"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { BufferGeometry } from "three";
import type { StarDesignId } from "@/config/starDesigns.config";
import type { StarGlowSpec, StarLod } from "@/config/starModels.config";
import { useDeviceStore } from "@/store/useDeviceStore";
import { createStarAssets, type StarAssets } from "./starAssets";
import type { StarDesignLoad } from "./starDesignLoader";

const StarAssetsContext = createContext<StarAssets | null>(null);

/**
 * Owns one StarAssets per canvas and disposes it on unmount (MFW-140; the pattern of OrnamentAssetsProvider). `loadDesign` is read
 * once, at mount. The set is created in an effect so StrictMode's simulated unmount disposes the first set and the re-run effect
 * creates the one the children get. Children render from the commit after the set exists.
 */
export function StarAssetsProvider({
  children,
  loadDesign,
  glow,
}: {
  children: ReactNode;
  loadDesign?: StarDesignLoad;
  /** MFW-178: the shine of the sky stars (read once, on mount). */
  glow?: StarGlowSpec;
}) {
  const loadRef = useRef(loadDesign);
  const glowRef = useRef(glow);
  const [assets, setAssets] = useState<StarAssets | null>(null);
  useEffect(() => {
    const created = createStarAssets({ loadDesign: loadRef.current, glow: glowRef.current });
    setAssets(created);
    return () => created.dispose();
  }, []);
  if (assets === null) return null;
  return <StarAssetsContext value={assets}>{children}</StarAssetsContext>;
}

export function useStarAssets(): StarAssets {
  const assets = useContext(StarAssetsContext);
  if (!assets) throw new Error("useStarAssets must be used inside <StarAssetsProvider>");
  return assets;
}

/**
 * The geometry of a star design at one LOD, or null while the classic glb loads (or after a failed load): the caller shows the
 * fallback sphere. The glb is requested only once the device profiler has decided the tier (`profiled`). The sparkle and the comet
 * exist at first render.
 */
export function useStarGeometry(design: StarDesignId, lod: StarLod): BufferGeometry | null {
  const assets = useStarAssets();
  const profiled = useDeviceStore((s) => s.profiled);
  useEffect(() => {
    if (profiled) assets.requestDesign(design, lod);
  }, [assets, profiled, design, lod]);
  // The version is the snapshot (a primitive), so React re-reads the cached geometry after every load.
  useSyncExternalStore(assets.subscribe, assets.getVersion, assets.getVersion);
  const read = useCallback(() => assets.geometry(design, lod), [assets, design, lod]);
  return read();
}
