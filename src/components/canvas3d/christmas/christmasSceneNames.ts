/** three.js `name`s of the Christmas scene objects (debugging aid and stable test selectors, MFW-100). */
export const CHRISTMAS_SCENE_OBJECT_NAMES = Object.freeze({
  trunk: "christmas-tree-trunk",
  crown: "christmas-tree-crown",
  skirt: "christmas-tree-skirt",
  /** MFW-173: the tiers only an overview shows. */
  plainSkirt: "christmas-tree-plain-skirt",
  star: "christmas-tree-star",
  ground: "christmas-snow-ground",
  ringPath: "christmas-plaza-ring-path",
  giftPileAnchor: "christmas-gift-pile-anchor",
  /** MFW-109: the tree-anchored group that rises when the band count grows. */
  riseGroup: "christmas-tree-rise",
});

/** aria-label of the Christmas canvas (the e2e chunk check looks for it in the fetched scripts). */
export const CHRISTMAS_SCENE_CANVAS_LABEL = "Orthographic Christmas tree scene";

/** aria-label of the Christmas viewport section. */
export const CHRISTMAS_SCENE_SECTION_LABEL = "Christmas tree preview";
