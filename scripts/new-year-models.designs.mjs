// New Year wish-star design table for scripts/new-year-models.mjs (MFW-139, backlog 17.14; docs/design/models.md §14).
// Data only, in the OrnamentDesignSpec format of scripts/christmas-models.designs.mjs. star_classic_01 reuses the owner's
// decimated star_01 sources (assets/christmas/decimated/star_01.<lod>.glb, `sourceId`) and recolours them gold. No `frame`:
// star_01 already has +Y up and faces ±Z (§12f).

/** DRAFT gold of star_classic_01: the MFW-76 marigold yellow (MARIGOLD.YELLOW in scripts/krathong-models.designs.mjs). */
export const STAR_CLASSIC_GOLD = "#DDAC56";

/** @type {readonly import("./christmas-models.designs.mjs").OrnamentDesignSpec[]} */
export const NEW_YEAR_MODEL_DESIGNS = Object.freeze([
  Object.freeze({
    id: "star_classic_01",
    sourceId: "star_01",
    sourceFile: "model-1.glb",
    referenceImage: "ref-01.41.57.png",
    hook: false,
    rules: [{ region: "body", color: STAR_CLASSIC_GOLD, shape: { kind: "any" } }],
  }),
]);
