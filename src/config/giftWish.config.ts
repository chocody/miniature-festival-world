/**
 * MFW-175 (backlog 16.51): opening someone's public wish at random. Shared by the Christmas gift and, later, the New Year shooting star
 * (17.36). DRAFT unless marked technical.
 */
export const GIFT_WISH = Object.freeze({
  /** The most zones one press asks the server for while it looks for a wish. Zones already loaded cost nothing. */
  maxZoneLoads: 3,
  /** A wish does not come back while it is among this many last ones, unless nothing else is left. */
  recentSize: 5,
  /** Looking for a wish gives up after this long; what is loaded by then still counts. Technical. */
  timeoutMs: 8_000,
  /** How long "nothing to open" or "could not load" stays in the step panel. */
  messageMs: 6_000,
});
