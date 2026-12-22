"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GIFT_WISH } from "@/config/giftWish.config";
import { createRecentWishes, findRandomWish, type PickedWish, type RandomWishResult } from "@/core/world/randomWish";
import { linearZoneCount } from "@/core/world/riverStretches";
import type { WishFlight, WishFlightProps } from "@/core/world/wishFlight";
import type { PublicCreation } from "@/services/api/creationTypes";
import { getReportSession } from "@/services/api/reportClient";
import { fetchZoneItems } from "@/services/api/zoneClient";
import { getZonePagination } from "@/services/api/zonePagination";
import { getMyCreationsVault } from "@/services/auth/myCreationsVault";
import { useWorldStore } from "@/store/useWorldStore";
import type { ChristmasOrnamentInspect } from "./ChristmasOrnamentInspect";

/*
 * MFW-175 (backlog 16.51), MFW-176 (17.36): opens someone's public wish at random, for the Christmas gift and the New Year shooting star.
 * It picks a creation (core/world/randomWish), brings its zone into the stream and hands the scene a flight there; when that arrives, the
 * ordinary bubble opens as after a tap. Public data only, from the public zone endpoint (invariant C); the last picks stay in memory.
 */

export type RandomWishPhase = "idle" | "loading" | "flying";

export interface RandomWishOptions {
  /** The shared world with its 3D scene. */
  readonly enabled: boolean;
  readonly inspect: ChristmasOrnamentInspect;
  /** Module-level: does the scene draw this creation of the zone? */
  readonly isDrawn: (id: string, zoneId: number, items: readonly PublicCreation[]) => boolean;
  /** Module-level: shown when there is nothing to open, or no connection. */
  readonly copy: { readonly empty: string; readonly failed: string };
  /** Stable. */
  readonly random: () => number;
}

export interface RandomWish {
  readonly phase: RandomWishPhase;
  /** Nothing to open, or no connection; null most of the time. */
  readonly message: string | null;
  /** Looks for a wish and goes there. No-op while one is on its way. `quiet`: says nothing when there is none. */
  readonly start: (quiet?: boolean) => void;
  /** As a button: starts one, or takes back the one that is flying. */
  readonly press: () => void;
  readonly cancel: () => void;
  /** Stable. Ends only a wish that is still being looked for. */
  readonly cancelSearch: () => void;
  /** The scene prop; undefined outside the shared world. */
  readonly scene: WishFlightProps | undefined;
}

/** One wish, from the press to the bubble. */
interface Session {
  readonly controller: AbortController;
  flight: WishFlight | null;
}

const listsWish = (items: readonly PublicCreation[] | undefined, id: string) =>
  items?.some((x) => x.id === id && x.publicWishText !== null) === true && !getReportSession().hasReported(id);

function ownIds(): ReadonlySet<string> {
  const { eventId } = useWorldStore.getState();
  try {
    return new Set(eventId === null ? [] : getMyCreationsVault().list(eventId, Date.now()).map((entry) => entry.id));
  } catch {
    return new Set(); // no storage: this device lists nothing as its own
  }
}

async function pickWish(
  recent: readonly string[],
  signal: AbortSignal,
  { isDrawn, random }: Pick<RandomWishOptions, "isDrawn" | "random">,
): Promise<RandomWishResult<PublicCreation>> {
  const { eventId, zoneCount, currentZoneId, streamedZoneItems } = useWorldStore.getState();
  if (eventId === null || zoneCount === null || currentZoneId === null) return { kind: "failed" }; // the world itself did not load
  const own = ownIds();
  const reports = getReportSession();
  return findRandomWish<PublicCreation>({
    zoneCount: linearZoneCount(zoneCount, currentZoneId),
    loaded: streamedZoneItems,
    loadZone: async (zoneId) => {
      const zone = await fetchZoneItems(eventId, zoneId, { signal });
      return zone.ok ? zone.items : null;
    },
    maxLoads: GIFT_WISH.maxZoneLoads,
    isExcluded: ({ id }, zoneId, items) => own.has(id) || reports.hasReported(id) || !isDrawn(id, zoneId, items),
    recent,
    random,
  });
}

export function useRandomWish({ enabled, inspect, isDrawn, copy, random }: RandomWishOptions): RandomWish {
  const [phase, setPhase] = useState<RandomWishPhase>("idle");
  const [flight, setFlight] = useState<WishFlight | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [recent] = useState(() => createRecentWishes(GIFT_WISH.recentSize));
  const sessionRef = useRef<Session | null>(null);
  const seqRef = useRef(0);
  const { tapped, close: closeInspect } = inspect;
  const openWish = inspect.scene?.onOrnamentTapped;

  /** Ends the press, wherever it is; no bubble opens after this. */
  const cancel = useCallback(() => {
    const session = sessionRef.current;
    if (session === null) return;
    sessionRef.current = null;
    session.controller.abort();
    setPhase("idle");
    setFlight(null);
  }, []);

  const cancelSearch = useCallback(() => {
    if (sessionRef.current?.flight === null) cancel();
  }, [cancel]);

  const lead = useCallback((session: Session, wish: PickedWish) => {
    seqRef.current += 1;
    session.flight = { ...wish, seq: seqRef.current };
    setPhase("flying");
    setFlight(session.flight);
  }, []);

  const start = useCallback(
    (quiet = false) => {
      if (!enabled || sessionRef.current !== null) return; // a press while a zone loads is not kept for later
      const session: Session = { controller: new AbortController(), flight: null };
      sessionRef.current = session;
      closeInspect();
      setMessage(null);
      setPhase("loading");
      const { signal } = session.controller;
      const timer = setTimeout(() => session.controller.abort(), GIFT_WISH.timeoutMs);
      void pickWish(recent.ids, signal, { isDrawn, random }).then((result) => {
        clearTimeout(timer);
        if (sessionRef.current !== session) return; // cancelled
        if (result.kind !== "picked") {
          cancel();
          if (!quiet) setMessage(copy[result.kind]);
          return;
        }
        recent.add(result.wish.id);
        lead(session, result.wish); // first: the zone change below is then the flight's own
        getZonePagination().showLoadedZone(result.wish.zoneId, result.items);
      });
    },
    [enabled, isDrawn, copy, random, recent, cancel, lead, closeInspect],
  );

  const press = useCallback(() => {
    if (sessionRef.current?.flight) cancel();
    else start();
  }, [cancel, start]);

  const onArrive = useCallback(
    (seq: number) => {
      const wish = sessionRef.current?.flight ?? null;
      if (wish === null || wish.seq !== seq) return;
      cancel();
      // It may have been reported, hidden or reloaded away in the meantime: then the flight just ends.
      if (listsWish(useWorldStore.getState().streamedZoneItems[wish.zoneId], wish.id)) openWish?.(wish.id);
    },
    [cancel, openWish],
  );

  // Another step, another world or an unmount.
  useEffect(() => {
    if (!enabled) return;
    return () => {
      cancel();
      setMessage(null);
    };
  }, [enabled, cancel]);

  // The visitor opened a creation on the way: that one stays.
  useEffect(() => {
    if (tapped !== null) cancel();
  }, [tapped, cancel]);

  useEffect(() => {
    if (message === null) return;
    const timer = setTimeout(() => setMessage(null), GIFT_WISH.messageMs);
    return () => clearTimeout(timer);
  }, [message]);

  const scene = useMemo<WishFlightProps | undefined>(
    () => (enabled ? { flight, onArrive, onCancel: cancel } : undefined),
    [enabled, flight, onArrive, cancel],
  );
  return { phase, message, start, press, cancel, cancelSearch, scene };
}
