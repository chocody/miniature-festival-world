/** GET /api/time body builder (MFW-146). Server-only; returns only `{ now }` and reads nothing else. */
export function serverTimeResponse(nowMs: number): Response {
  return Response.json({ now: new Date(nowMs).toISOString() }, { status: 200, headers: { "Cache-Control": "no-store" } });
}
