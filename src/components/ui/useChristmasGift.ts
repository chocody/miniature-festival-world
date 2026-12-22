"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChristmasGiftProps, GiftFlight } from "@/components/canvas3d/christmas/useGiftFlight";
import { CHRISTMAS_GIFT_COPY } from "@/config/events/christmas.copy";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { GIFT_WISH } from "@/config/giftWish.config";
import { createRecentWishes, findRandomWish, type PickedWish, type RandomWishResult } from "@/core/world/randomWish";
import { linearZoneCount } from "@/core/world/riverStretches";
import { bandOrnamentPlacements } from "@/core/world/treeOrnaments";
import type { PublicCreation } from "@/services/api/creationTypes";
import { getReportSession } from "@/services/api/reportClient";
import { fetchZoneItems } from "@/services/api/zoneClient";
import { getZonePagination } from "@/services/api/zonePagination";
import { getMyCreationsVault } from "@/services/auth/myCreationsVault";
import { useWorldStore } from "@/store/useWorldStore";
import type { ChristmasOrnamentInspect } from "./ChristmasOrnamentInspect";

/*
 * MFW-175 (backlog 16.51): the gift button. A press picks a random ornament with a public wish (core/world/randomWish), brings its band
 * into the stream and hands the scene a flight there; when the guiding star arrives, the ordinary bubble opens as after a tap. Public data
 * only, from the public zone endpoint (invariant C); the last picks stay in memory.
 */

export type GiftPhase = "idle" | "loading" | "flying";

export interface ChristmasGift {
  readonly phase: GiftPhase;
  /** Nothing to open, or no connection; null most of the time. */
  readonly message: string | null;
  readonly press: () => void;
  /** The scene prop; undefined outside the shared world. */
  readonly scene: ChristmasGiftProps | undefined;
}

/** One press, from the button to the bubble. */
interface Session {
  readonly controller: AbortController;
  flight: GiftFlight | null;
}

const systemRandom = () => Math.random();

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

async function pickWish(recent: readonly string[], signal: AbortSignal, random: () => number): Promise<RandomWishResult<PublicCreation>> {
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
    isExcluded: ({ id }, zoneId, items) =>
      own.has(id) || reports.hasReported(id) || !bandOrnamentPlacements(CHRISTMAS_TREE, zoneId, items).some((p) => p.id === id),
    recent,
    random,
  });
}

/** `enabled`: the Christmas shared world with its 3D scene. `random`: tests pass their own. */
export function useChristmasGift(enabled: boolean, inspect: ChristmasOrnamentInspect, random: () => number = systemRandom): ChristmasGift {
  const [phase, setPhase] = useState<GiftPhase>("idle");
  const [flight, setFlight] = useState<GiftFlight | null>(null);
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

  const lead = useCallback((session: Session, wish: PickedWish) => {
    seqRef.current += 1;
    session.flight = { ...wish, seq: seqRef.current };
    setPhase("flying");
    setFlight(session.flight);
  }, []);

  const press = useCallback(() => {
    if (!enabled) return;
    if (sessionRef.current !== null) {
      if (sessionRef.current.flight !== null) cancel();
      return; // a press while a band loads is not kept for later
    }
    const session: Session = { controller: new AbortController(), flight: null };
    sessionRef.current = session;
    closeInspect();
    setMessage(null);
    setPhase("loading");
    const { signal } = session.controller;
    const timer = setTimeout(() => session.controller.abort(), GIFT_WISH.timeoutMs);
    void pickWish(recent.ids, signal, random).then((result) => {
      clearTimeout(timer);
      if (sessionRef.current !== session) return; // cancelled
      if (result.kind !== "picked") {
        cancel();
        setMessage(CHRISTMAS_GIFT_COPY[result.kind]);
        return;
      }
      recent.add(result.wish.id);
      getZonePagination().showLoadedZone(result.wish.zoneId, result.items);
      lead(session, result.wish);
    });
  }, [enabled, random, recent, cancel, lead, closeInspect]);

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

  // The visitor opened an ornament on the way: that one stays.
  useEffect(() => {
    if (tapped !== null) cancel();
  }, [tapped, cancel]);

  useEffect(() => {
    if (message === null) return;
    const timer = setTimeout(() => setMessage(null), GIFT_WISH.messageMs);
    return () => clearTimeout(timer);
  }, [message]);

  const scene = useMemo<ChristmasGiftProps | undefined>(
    () => (enabled ? { flight, onArrive, onCancel: cancel } : undefined),
    [enabled, flight, onArrive, cancel],
  );
  return { phase, message, press, scene };
}
