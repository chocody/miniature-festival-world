import { test } from "@playwright/test";
import { expectLoadingScreenLifecycle } from "./helpers/loadingScreen";

/** MFW-162 (backlog 16.46): the Loy Krathong loading screen shows first, with its greetings, then hides once the scene is ready. */
test("LSE1 Loy Krathong: loading screen with greetings, then the scene", async ({ page, request }) => {
  await expectLoadingScreenLifecycle(page, request, "loy_krathong");
});
