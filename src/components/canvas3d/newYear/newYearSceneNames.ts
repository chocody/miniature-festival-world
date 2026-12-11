/** three.js `name`s of the New Year scene shell objects (debugging aid and stable test selectors, MFW-135). */
export const NEW_YEAR_SCENE_OBJECT_NAMES = Object.freeze({
  ground: "new-year-plaza-ground",
  ringPath: "new-year-plaza-ring-path",
  plinth: "new-year-sculpture-plinth",
  sculpture: "new-year-sculpture-2027",
  skyGradient: "new-year-sky-gradient",
  backgroundStars: "new-year-background-stars",
});

/** MFW-149: three.js `name`s of the plaza effects (the launchpad part and the invisible tap proxies). */
export const NEW_YEAR_PLAZA_FX_OBJECT_NAMES = Object.freeze({
  launchpads: "new-year-launchpads",
  launchpadTapPrefix: "new-year-launchpad-tap-",
  sculptureTap: "new-year-sculpture-tap",
  /** MFW-166: the invisible ground disc whose empty-ground tap launches a firework. */
  groundTap: "new-year-ground-tap",
});

/** MFW-143: the three.js `name` of the group the sky rise moves (zone-anchored objects). Not part of the shell mesh names above. */
export const NEW_YEAR_SKY_RISE_GROUP_NAME = "new-year-sky-rise";

/** MFW-167: the three.js `name` of the group the plaza turn rotates (the sign, the village, the pads and the plaza effects). */
export const NEW_YEAR_PLAZA_TURN_GROUP_NAME = "new-year-plaza-turn";
