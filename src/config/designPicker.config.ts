import type { FestivalEventId } from "./events/types";
import { KRATHONG_DESIGN_LABELS, ORNAMENT_DESIGN_LABELS, STAR_DESIGN_LABELS } from "./customizer.config";
import { KRATHONG_DESIGN_IDS, krathongDesignThumbnailUrl } from "./krathongDesigns.config";
import { ORNAMENT_DESIGN_IDS } from "./ornamentDesigns.config";
import { ornamentDesignThumbnailUrl } from "./ornamentModels.config";
import { STAR_DESIGN_IDS } from "./starDesigns.config";
import { starDesignThumbnailUrl } from "./starModels.config";

/** One event's design picker row (MFW-106): ids in display order, accessible names and thumbnails. Plain config (no react / three). */
export interface DesignPickerSpec {
  readonly ids: readonly string[];
  /** Accessible name (Thai, never shown). Throws for an id not in `ids`. */
  label(id: string): string;
  /** Throws for an id not in `ids`. */
  thumbnailUrl(id: string): string;
}

function makePicker(
  ids: readonly string[],
  labels: Readonly<Record<string, string>>,
  thumbnail: (id: never) => string,
): DesignPickerSpec {
  const known = new Set(ids);
  const check = (id: string) => {
    if (!known.has(id)) throw new Error(`unknown design: ${id}`);
  };
  return Object.freeze({
    ids: Object.freeze([...ids]),
    label(id: string) {
      check(id);
      return labels[id];
    },
    thumbnailUrl(id: string) {
      check(id);
      return thumbnail(id as never);
    },
  });
}

const PICKERS: ReadonlyMap<FestivalEventId, DesignPickerSpec> = new Map<FestivalEventId, DesignPickerSpec>([
  ["loy_krathong", makePicker(KRATHONG_DESIGN_IDS, KRATHONG_DESIGN_LABELS, krathongDesignThumbnailUrl)],
  ["christmas", makePicker(ORNAMENT_DESIGN_IDS, ORNAMENT_DESIGN_LABELS, ornamentDesignThumbnailUrl)],
  ["new_year", makePicker(STAR_DESIGN_IDS, STAR_DESIGN_LABELS, starDesignThumbnailUrl)],
]);

/** The design picker of an event, or null when the event has none (stubs, no event). */
export function getDesignPicker(eventId: FestivalEventId | null): DesignPickerSpec | null {
  return eventId === null ? null : (PICKERS.get(eventId) ?? null);
}
