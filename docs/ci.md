# CI and merge gate

## What CI runs

Workflow: `.github/workflows/ci.yml`, on every pull request and on push to `main` (superseded runs on the same ref
are cancelled). Three workflow jobs: `checks`, an `e2e` matrix of five shards (two Loy, two Christmas, one New Year), and `ci` (the e2e suite outgrew one 20-minute job; owner decision 2026-11-27: Loy runs as two parallel shards; every further festival project is one shard of its own, MFW-89; Christmas is two since it passed 25 minutes on a slow runner, MFW-175):

| Job | Steps |
| --- | --- |
| `checks` | `pnpm install --frozen-lockfile` → `pnpm typecheck` → `pnpm lint` → `pnpm test` → `pnpm build` |
| `e2e (1/2)`, `e2e (2/2)` | `pnpm install --frozen-lockfile` → `pnpm exec playwright install --with-deps chromium` → `pnpm e2e --project=chromium --shard=<n>/2` (Loy) |
| `e2e (christmas 1/2)`, `e2e (christmas 2/2)` | same setup → `pnpm e2e --project=christmas --shard=<n>/2` |
| `e2e (new-year)` | same setup → `pnpm e2e --project=new-year` |
| `ci` | needs `checks` and `e2e`; succeeds only when `checks` and every `e2e` job succeeded (any failure, cancellation or skip fails it) |

The merge gate reads only the check-run named `ci` (below), so it covers every job. `ci-info` shows the `ci` job's
annotations, lists every job of the same run (name, conclusion, failed step) and tails the log of the first failing
job other than `ci` (`failingJob`), since the `ci` job's own log is only the aggregator.

On failure each e2e shard uploads its Playwright report and traces as the `playwright-report-1`, `playwright-report-2`, `playwright-report-christmas-1`, `playwright-report-christmas-2` or `playwright-report-new-year` artifact.

## Run locally

Use the same commands as CI:

```
pnpm install
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm exec playwright install chromium   # once
pnpm e2e
```

`pnpm e2e` starts one production server per Playwright project:

- Loy (project `chromium`) on `E2E_PORT` (3100) with `MFW_ACTIVE_EVENT_OVERRIDE=loy_krathong`.
- Christmas (project `christmas`) on `E2E_PORT + 100` (3200) with `MFW_ACTIVE_EVENT_OVERRIDE=christmas`.
- New Year (project `new-year`) on `E2E_PORT + 200` (3300) with `MFW_ACTIVE_EVENT_OVERRIDE=new_year`.

The three servers start one after the other and share one build (`pnpm build && pnpm start -p 3100`, then
`pnpm start -p 3200`, then `pnpm start -p 3300`). All three run for any selection, because Playwright's webServer is global
and not per project. `--project=chromium`, `--project=christmas` or `--project=new-year` selects the tests. Files named
`christmas-*.spec.ts` belong to the Christmas project only, and files named `new-year-*.spec.ts` to the New Year project only.
The New Year server is enabled only because the e2e servers run without `VERCEL_ENV=production`
(`EVENT_FEATURE_FLAGS.new_year = "non_production"`, MFW-127); a shell that exports it makes the New Year e2e fail.

Outside CI it reuses a server already running on a port. Chromium runs with software WebGL
(SwiftShader) so WebGL works without a GPU. Preview deployments have no Supabase env, so e2e must not depend on it.
`E2E_PORT=<port>` changes the base port (parallel worktrees); `PW_CHROMIUM_PATH=<executable>` uses a pre-installed
Chromium (cloud sessions — never `playwright install` there). CI sets neither.

Perf e2e FPS (owner decision 2026-12-02): FPS thresholds in perf specs (e.g. `christmas-ornaments.spec.ts` CE1, > the
drop-to-LOW FPS on LOW) are asserted in the local / loop full verify (`CI=1 pnpm e2e`) that runs before every merge. GitHub
CI only records them (a test annotation plus the JSON attachment) and does not fail on FPS, because its SwiftShader runner is
noisy and about 2× slower. The switch is exactly `GITHUB_ACTIONS=true` (`recordsFpsOnly` in
`tests/e2e/fixtures/christmasOrnamentFixtures.ts`, pinned by `tests/unit/christmas-ornament-e2e-fixtures.test.ts`), so
`CI=1` alone still asserts.

## Preview links per festival

- On a PR preview or on staging, open `<preview-url>/?event=christmas`, `<preview-url>/?event=loy_krathong` or `<preview-url>/?event=new_year`. The DRAFT
  button at the end of the top-left HUD column lists the enabled festivals (New Year is listed too; its page is still the placeholder river scene until the L17 scene cards land) and reloads with `?event=`.
- With no `?event=`, the preview opens what `MFW_ACTIVE_EVENT_OVERRIDE` says, then the code constant, then the dates.
- An empty `?event=` counts as absent and falls back to the order above, by design.
- An unknown or disabled id shows the calm no-event screen.
- Production ignores `?event=` and shows no chooser (code constant and date rules only).
- Creating on a festival picked only by `?event=` may be refused (`event_closed`), because `POST /api/creations` does not read the
  query (open question, MFW-155 option a). For a full create flow, set `MFW_ACTIVE_EVENT_OVERRIDE` on that preview.
- To rehearse New Year midnight on a preview or staging, set `MFW_COUNTDOWN_TARGET_OVERRIDE` to an ISO time with an offset
  (e.g. `2026-12-10T21:00:00+07:00`); invalid values and production ignore it (MFW-146).

## Adding a festival project

For a new festival `<name>`:

1. Add a row to `E2E_EVENT_PROJECTS` in `playwright.config.ts`.
2. Add a matrix `include` row to the `e2e` job in `.github/workflows/ci.yml`.
3. Add a row to the job table above (`e2e (<name>)`). `tests/unit/playwright-config.test.ts` (PC8) fails until steps 2 and 3 are done.

## CI time

Baselines measured by the lead from GitHub job timings on 2026-11-27 (runs 46060755796, 46059760197, 46058671661;
before MFW-89):

| Job | Time |
| --- | --- |
| `checks` | 110–169 s |
| `e2e (1/2)` | 331–387 s (setup steps, checkout to playwright install, take 25–53 s of each) |
| `e2e (2/2)` | 222–330 s (same setup cost) |
| `e2e (christmas)` (one shard then) | (a) local: measured by the serialized verify (both projects in one `pnpm e2e`); (b) CI job time: 60 s (run 46063090596 on e6765ab, first PR run) |
| `e2e (new-year)` | (a) local: `5 passed (30.2s)` (`pnpm e2e tests/e2e/new-year-smoke.spec.ts tests/e2e/christmas-smoke.spec.ts`, all three servers, after the build, 2026-12-04); (b) CI job time: 70 s (run 48348153102 on 75d4f60, first PR run) |

Workflow wall time is about 5.5–6.5 min, bounded by the slowest Loy shard. Expected impact of the New Year shard: it
runs in parallel, so wall time stays bounded by the slowest Loy shard; runner minutes go up by about one job; every e2e job
(both Loy shards and Christmas) pays one more idle `next start` (startup only; it is not exercised).

The whole Christmas project took 10 min on a fast runner and over 25 min, the job's limit, on a slow one (runs of 2026-12-22), so it is
two shards (MFW-175). On CI a single test may take 180 s (`E2E_CI_TEST_TIMEOUT_MS`), so a slow runner alone does not fail it.

## Merge gate

This repo is private on GitHub Free, so branch protection is unavailable. The gate is enforced by the
loop-ticket automation:

1. Open the PR.
2. Poll the `ci` check-run of exactly `<sha>` (`GET repos/…/commits/<sha>/check-runs?check_name=ci&filter=latest`)
   until it completes — not `--required`, not every check: with no branch protection there are no required
   checks, so that would wait on nothing.
3. Confirm: that check-run concluded `success`, and the PR head (`GET repos/…/pulls/<pr>` `.head.sha`) is
   still `<sha>`.
4. Only then squash-merge pinned to the sha: `node scripts/gh-rest.mjs pr-merge <pr> --sha <sha>`
   (`PUT repos/…/pulls/<pr>/merge` with `merge_method=squash` and `sha=<sha>`, so GitHub refuses if anything
   was pushed after the checks ran); the script re-reads the PR and its `merged` field decides.

Steps 2–3 are scripted in `scripts/wait-ci.sh`, run as
`node scripts/gh-rest.mjs exec -- bash scripts/wait-ci.sh <pr> <sha> [ignore-check-run-id]`; it never merges.
It is REST only. It polls only the `ci` check-run of exactly `<sha>` until it completes or `WAIT_CI_TIMEOUT_S`
(default 2700 s) expires (so a stuck preview check can never hang it), fails if the PR head moves or more than
one `ci` check-run exists, then cross-checks step 3 by re-reading the same check-run by id. The last line is
`GATE: PASS sha=<sha> check-run=<id>` or `GATE: FAIL <reason>`; anything else counts as a failure. After a re-run
(`node scripts/gh-rest.mjs ci-rerun <sha>`) pass the failed check-run id as the third argument so the old result
is ignored. GraphQL-backed `gh` subcommands are not used (they are blocked in cloud sessions).
`scripts/gh-rest.mjs` sets `GH_TOKEN` from `gh auth token -u chocody` locally (the machine's default account is
another user) and relies on the network proxy in a cloud session.

PRs of tickets labelled `privacy`, `db` or `migration` (or touching `supabase/**`) pass the same gate but are
merged by the owner, not the loop (label `owner-merge`).

Never merge on pending or failed checks. If `ci` fails, fix the cause and push; do not skip or loosen a check.
loop-ticket allows one CI fix per ticket; a second failure parks the ticket with `needs-human`.

## Production deploys (release branch)

- `ci.yml` runs on PRs and on push to `main`, not on `release`. That is enough: `release` only points at a `main` sha whose `ci` check-run succeeded, which `release-ff` checks before it moves.
- From 19 Dec 2026 production deploys from `release`, so merging to `main` no longer deploys production. Staging keeps tracking `main`.
- The owner moves it: `node scripts/gh-rest.mjs release-ff --sha <main-sha> --check`, then the same with `--owner-approved` (fast-forward only, never forced).
- Rollback: Vercel Instant Rollback to the previous production deployment, or fix forward on `main`. Steps: [docs/runbooks/release.md](runbooks/release.md) (`docs/runbooks/release.md`).
