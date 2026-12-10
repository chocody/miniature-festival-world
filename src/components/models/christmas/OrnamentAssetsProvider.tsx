"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { OrnamentDesignId } from "@/config/ornamentDesigns.config";
import type { OrnamentLod } from "@/config/ornamentModels.config";
import { useDeviceStore } from "@/store/useDeviceStore";
import { createOrnamentAssets, type OrnamentAssets, type OrnamentDesignAsset } from "./ornamentAssets";
import type { OrnamentDesignLoad } from "./ornamentDesignLoader";

const OrnamentAssetsContext = createContext<OrnamentAssets | null>(null);

/**
 * Owns one OrnamentAssets per canvas and disposes it on unmount. `loadDesign`: tests inject a loader (MFW-101); it is read once,
 * at mount (a later prop change is ignored). The set is created in an effect (MFW-104): StrictMode's simulated unmount disposes
 * (and latches) the first set, and the re-run effect creates the set the children get, so later loads still land. Children
 * render from the commit after the set exists.
 */
export function OrnamentAssetsProvider({ children, loadDesign }: { children: ReactNode; loadDesign?: OrnamentDesignLoad }) {
  const loadRef = useRef(loadDesign);
  const [assets, setAssets] = useState<OrnamentAssets | null>(null);
  useEffect(() => {
    const created = createOrnamentAssets({ loadDesign: loadRef.current });
    setAssets(created);
    return () => created.dispose();
  }, []);
  if (assets === null) return null;
  return <OrnamentAssetsContext value={assets}>{children}</OrnamentAssetsContext>;
}

export function useOrnamentAssets(): OrnamentAssets {
  const assets = useContext(OrnamentAssetsContext);
  if (!assets) throw new Error("useOrnamentAssets must be used inside <OrnamentAssetsProvider>");
  return assets;
}

/**
 * An owner-made ornament design at one LOD, or null while it loads (or after a failed load, or without a glb source: the
 * caller shows the fallback sphere). The file is requested only once the device profiler has decided the tier (`profiled`).
 */
export function useOrnamentDesign(design: OrnamentDesignId, lod: OrnamentLod): OrnamentDesignAsset | null {
  const assets = useOrnamentAssets();
  const profiled = useDeviceStore((s) => s.profiled);
  useEffect(() => {
    if (profiled) assets.requestDesign(design, lod);
  }, [assets, profiled, design, lod]);
  const read = useCallback(() => assets.design(design, lod), [assets, design, lod]);
  return useSyncExternalStore(assets.subscribeDesigns, read, read);
}

/** Whether the design is still loading (MFW-161); re-renders when it loads or fails. Does not request it (see useOrnamentDesign). */
export function useOrnamentDesignPending(design: OrnamentDesignId, lod: OrnamentLod): boolean {
  const assets = useOrnamentAssets();
  const read = useCallback(() => assets.designPending(design, lod), [assets, design, lod]);
  return useSyncExternalStore(assets.subscribeDesigns, read, read);
}
