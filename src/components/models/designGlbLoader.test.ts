import { afterEach, describe, expect, it, vi } from "vitest";
import { createDesignGlbLoader, isAnyDesignGlbLoading, subscribeAnyDesignGlbLoads } from "./designGlbLoader";

afterEach(() => vi.unstubAllGlobals());

describe("design GLB loader registry (MFW-162)", () => {
  it("DL1 any instance with a file in flight makes the registry loading; it notifies on every change", async () => {
    const settle: (() => void)[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>((resolve) => settle.push(() => resolve(new Response(new ArrayBuffer(4)))))),
    );
    const a = createDesignGlbLoader(() => "a", "a");
    const b = createDesignGlbLoader(() => "b", "b");
    const listener = vi.fn();
    const off = subscribeAnyDesignGlbLoads(listener);
    expect(isAnyDesignGlbLoading()).toBe(false);
    const pa = a.load("/a.glb");
    const pb = b.load("/b.glb");
    expect(isAnyDesignGlbLoading()).toBe(true);
    settle[0]();
    await pa;
    await Promise.resolve();
    expect(isAnyDesignGlbLoading()).toBe(true); // b still in flight
    settle[1]();
    await pb;
    await Promise.resolve();
    expect(isAnyDesignGlbLoading()).toBe(false);
    expect(listener.mock.calls.length).toBeGreaterThanOrEqual(3);
    off();
    const before = listener.mock.calls.length;
    void a.load("/a2.glb");
    expect(listener.mock.calls.length).toBe(before);
    a.reset();
    b.reset();
    expect(isAnyDesignGlbLoading()).toBe(false);
  });
});
