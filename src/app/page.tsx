import { io } from "next/cache";
import { Suspense } from "react";
import { ActiveEventView } from "@/components/ui/ActiveEventView";
import { resolvePageActiveEvent, type PageSearchParams } from "@/services/api/activeEvent";
import { resolveCountdownTargetMs } from "@/services/api/countdownTarget";

const resolveNow = (query: Promise<PageSearchParams>) => resolvePageActiveEvent(Date.now(), query);

/** Resolved per request on the server clock, never at build time (MFW-53). The query is read only here (MFW-155). */
async function ActiveEventEntry({ query }: { readonly query: Promise<PageSearchParams> }) {
  await io();
  const { resolution, chooser } = await resolveNow(query);
  return <ActiveEventView resolution={resolution} chooser={chooser} countdownTargetAtMs={resolveCountdownTargetMs()} />;
}

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <main className="flex w-full flex-1 flex-col">
      <Suspense fallback={null}>
        <ActiveEventEntry query={searchParams} />
      </Suspense>
    </main>
  );
}
