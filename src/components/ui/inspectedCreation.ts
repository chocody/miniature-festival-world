import { getDesignPicker } from "@/config/designPicker.config";
import type { FestivalEventId } from "@/config/events/types";
import { parseOrnamentAppearance } from "@/core/customization/ornamentAppearance";
import { parseStarAppearance } from "@/core/customization/starAppearance";
import type { EventAppearance } from "@/core/customization/types"; // type-only: the barrel pulls in three
import type { PublicCreation } from "@/services/api/creationTypes";

/** The ONLY data the InspectPopup gets (invariant C): no owner token/hash, no private wish, no zone/time; a display name only next to an open wish. */
export interface InspectedCreation {
  readonly id: string; // for the report request only; never displayed
  readonly appearance: EventAppearance;
  readonly publicWishText: string | null;
  readonly displayName: string | null; // only with an open wish (owner decision 29)
}

/** Structural source (RiverFlowItem fits). */
export interface InspectableSource {
  readonly id: string;
  readonly appearance: EventAppearance;
  readonly publicWishText?: string | null;
  readonly displayName?: string | null;
}

/**
 * Explicit allowlist copy. publicWishText: a string with non-whitespace content → that string (unchanged); anything else → null.
 * displayName: kept only next to an open wish and only when it has non-whitespace content; else null (owner decision 29).
 */
export function pickInspectedCreation(source: InspectableSource): InspectedCreation {
  const wish = source.publicWishText;
  const publicWishText = typeof wish === "string" && wish.trim() !== "" ? wish : null;
  const name = source.displayName;
  return {
    id: source.id,
    appearance: source.appearance,
    publicWishText,
    displayName: publicWishText !== null && typeof name === "string" && name.trim() !== "" ? name : null,
  };
}

/** Linear search (≤ ZONE_ITEM_CAP items); null when the id is not in the list (e.g. after a zone switch). */
export function findInspectedCreation(items: readonly InspectableSource[], id: string): InspectedCreation | null {
  for (let i = 0; i < items.length; i++) {
    if (items[i].id === id) return pickInspectedCreation(items[i]);
  }
  return null;
}

/**
 * MFW-112: the tapped Christmas ornament from the streamed bands (public data only), as the allowlist copy; null when the id is in no
 * band or its appearance is not an ornament. The appearance is the parser's fresh {design} copy, never the store object.
 */
export function findInspectedOrnament(streamed: Readonly<Record<number, readonly PublicCreation[]>>, id: string): InspectedCreation | null {
  return findInspectedByParser(streamed, id, parseOrnamentAppearance);
}

/** MFW-145: the tapped New Year star, same rules as findInspectedOrnament with the star appearance parser. */
export function findInspectedStar(streamed: Readonly<Record<number, readonly PublicCreation[]>>, id: string): InspectedCreation | null {
  return findInspectedByParser(streamed, id, parseStarAppearance);
}

function findInspectedByParser(
  streamed: Readonly<Record<number, readonly PublicCreation[]>>,
  id: string,
  parse: (appearance: unknown) => { readonly ok: true; readonly appearance: EventAppearance } | { readonly ok: false },
): InspectedCreation | null {
  for (const band of Object.keys(streamed)) {
    const items = streamed[Number(band)];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.id !== id) continue;
      const parsed = parse(item.appearance);
      if (!parsed.ok) continue;
      return pickInspectedCreation({ id: item.id, appearance: parsed.appearance, publicWishText: item.publicWishText, displayName: item.displayName });
    }
  }
  return null;
}

/** A design thumbnail for the inspect popup (non-Loy events; Loy keeps its own krathong path). */
export interface InspectDesignThumbnail {
  readonly designId: string;
  readonly label: string;
  readonly url: string;
}

/** The event's picker thumbnail of `appearance.design`; null without a picker, for Loy, without a string design or an unknown one. Never throws. */
export function inspectDesignThumbnail(eventId: FestivalEventId | null, appearance: EventAppearance): InspectDesignThumbnail | null {
  if (eventId === "loy_krathong") return null;
  const picker = getDesignPicker(eventId);
  if (picker === null) return null;
  const design: unknown = (appearance as { readonly design?: unknown }).design;
  if (typeof design !== "string" || !picker.ids.includes(design)) return null;
  return { designId: design, label: picker.label(design), url: picker.thumbnailUrl(design) };
}

/** What a tap on a river krathong shows: the owner's popup, someone else's wish bubble, or nothing (a closed wish of someone else). */
export type InspectTapOutcome = "panel" | "bubble" | "none";

/** Own krathong → "panel" (owner switch, reveal); another person's open wish → "bubble"; another person's closed wish → "none". */
export function inspectTapOutcome(c: InspectedCreation, isOwned: (id: string) => boolean): InspectTapOutcome {
  if (isOwned(c.id)) return "panel";
  return c.publicWishText !== null ? "bubble" : "none";
}
