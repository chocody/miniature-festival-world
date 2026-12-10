import { useMemo } from "react";
import type { ChristmasOrnamentInspectProps } from "@/components/canvas3d/christmas/ornamentInspect";
import type { NewYearStarInspectProps } from "@/components/canvas3d/newYear/starInspect";

/**
 * MFW-145 (backlog 17.20): maps the Christmas inspect hook's scene prop to the New Year chunk's own prop type (the chunk may not
 * import Christmas code). Undefined unless enabled and the hook has a scene prop; keyed on that prop, so its identity is stable.
 */
export function useStarInspectProps(scene: ChristmasOrnamentInspectProps | undefined, enabled: boolean): NewYearStarInspectProps | undefined {
  return useMemo(
    () => (enabled && scene ? { onStarTapped: scene.onOrnamentTapped, bubbleId: scene.bubbleId, bubbleRef: scene.bubbleRef } : undefined),
    [enabled, scene],
  );
}
