import { test } from "@playwright/test";
import { expectLoadingScreenLifecycle } from "./helpers/loadingScreen";

/** MFW-162 (backlog 16.46): the Christmas loading screen shows first, with its greetings, then hides once the scene is ready. */
test("LSE1 Christmas: loading screen with greetings, then the scene", async ({ page, request }) => {
  await expectLoadingScreenLifecycle(page, request, "christmas");
});
