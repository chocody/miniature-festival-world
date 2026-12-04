/** MFW-105: e2e literals of the Christmas winter village (no src/ imports; pinned by tests/unit/christmas-village-e2e-fixtures.test.ts). */

/** = CHRISTMAS_VILLAGE_OBJECT_NAMES (root, houseShells, villagerBodies, snowmen, giftPile) */
export const CHRISTMAS_E2E_VILLAGE_NAMES = {
  root: "christmas-village",
  houseShells: "christmas-village-house-shells",
  villagerBodies: "christmas-village-villager-bodies",
  snowmen: "christmas-snowmen",
  giftPile: "christmas-gift-pile",
} as const;

/** Triangles of the owner prop GLBs per LOD (= public/models/christmas/<id>.<lod>.glb index count / 3). */
export const CHRISTMAS_E2E_PROP_TRIANGLES = {
  snowman_01: { medium: 1500, low: 600 },
  gift_pile_01: { medium: 1494, low: 588 },
} as const;
