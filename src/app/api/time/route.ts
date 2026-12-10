import { io } from "next/cache";
import { serverTimeResponse } from "@/services/api/serverTime";

/** Server clock for the countdown (MFW-146). `io()` keeps it out of the build-time prerender. */
export async function GET(): Promise<Response> {
  await io();
  return serverTimeResponse(Date.now());
}
