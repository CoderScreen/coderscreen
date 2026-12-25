# Session replay: phases

Status: draft for review, 2026-12-05
Owner: Kuba
Design: [2026-12-session-recording.md](./2026-12-session-recording.md). This doc only covers order, scope and when each phase counts as done.

## How the work is split

- **Each phase is one PR** (two at most) that can ship and be rolled back on its own.
- **Capture before the player.** Phases 0 to 1b record and verify but show nothing. Recording can't be added to past sessions, so it should start early. The player waits for what the customer conversations (until 2026-12-30) say reviewers want.
- **Every phase has exit criteria measured in production**, not "merged". The next phase starts when they hold.
- **Every org is recorded.** There's no per-org switch: once a capture phase ships, it applies to everyone. Rolling a phase back means reverting its PR; recordings already stored stay readable.

## Overview

| Phase | What | Users see | Effort (focused days) | At ~5 h/week |
| --- | --- | --- | --- | --- |
| Fix | Durable Objects remove their alarm when wiped | No | Done | |
| 0 | Foundations: core package, table, buckets | No | 1.5 | ~2 weeks |
| 1a | Interview capture | Notice only | 2 | ~3 weeks |
| 1b | Assessment capture | Notice only | 1.5 | ~2 weeks |
| 2 | Interview player | Yes | 3 | ~5 weeks |
| 3 | Assessment player, summary in submission lists | Yes | 2 | ~3 weeks |
| 4 | Sharing links, retention | Yes | 2 | ~3 weeks |
| 5+ | Extensions (terminal, take-homes, candidate timeline, AI summary) | Yes | Each its own plan | |

```
Fix ─► 0 ─┬─► 1a ─┐
          └─► 1b ─┴─► 2 ─► 3 ─► 4 ─► 5+
```

1a and 1b only share phase 0, so they can be built in either order.

## Fix: Durable Objects remove their alarm when wiped

Done in this branch.

- `wipeStorage(storage)` in `apps/api/src/partykit/internal/docStore.ts` calls `deleteAlarm()` then `deleteAll()`.
- Used in `RoomServer` and `PrivateRoomServer`, both in `purge()` and in the `onLoad` path for a deleted room.
- Why: at our compatibility date (2025-06-01), `deleteAll()` leaves the alarm in place, so a pending export retry woke a deleted room's object, and `onLoad` threw "Room not found". Recording adds a second alarm user (`recordingIdle`), so this had to be right first.

## Phase 0: Foundations

Nothing records yet. Everything after this builds on it.

**Core package `packages/recording`** (plain TypeScript, no Cloudflare, database or React imports; source exports like `packages/common`):

- `format`: record blocks and segments, framed with lib0 (already a Yjs dependency), gzipped with `CompressionStream`, `formatVersion = 1`. A newer format raises `UnsupportedFormatError` so readers skip it.
- `model`: `Actor` (`human | agent | system`), `RecordEntry`, `SegmentData`, `StreamMeta`, `Marker`, `RecordingIndex`, `Trust` (`server | client | self_reported`).
- `kinds`: the `StreamKind` interface and registry, with three kinds: `events@1` (plus the shared event vocabulary and plain-words labels), `yjs-doc@1` (fingerprint = Yjs snapshot of state vector and delete set) and `editor-texts@1` (with `diffText`).
- `segments`: `buildSegment` / `buildSegments`. The state after a segment is rebuilt by replay, never read from a live object, so a crashed rollover can always be redone.
- `replay`: `replayStream` checks every segment boundary against the next snapshot. Damage (missing or corrupt segments, records that can't be applied, lost Yjs updates) is reported as an issue and replay carries on. `StreamCursor` is for the player: seek forwards or backwards with at most one segment of replay. A seek returns `ok`, `gap` (nothing readable at that time, so show a gap) or `superseded` (a newer seek started).
- `analyzers`: the `Analyzer` interface, `analyzeRecording` (one replay feeding every analyzer, building the timeline index) and `computeSessions`.
- `keys`: R2 key layout, org id first.
- Tests: a contract suite every kind must pass (round-trips, segmented replay equals direct replay, seeking at and around boundaries, missing segments reported), run against all three kinds. It includes a two-person Yjs session where the replay must match the server's document exactly.

Storage interfaces (`PendingStore`, sinks) live with their implementations in phase 1 instead of as abstract ports here.

**Database** (drizzle migration `0005_recordings.sql`; migrate prod before merging, per the migrations process):

- `recording: 'rec'` in `Entities` (`packages/common/src/id.ts`).
- `packages/db/src/recording.db.ts`: `recordings` only. Its owner is a unique foreign key (`room_id` or `assessment_submission_id`, exactly one set), so two requests starting it at once get the same row. All new tables; nothing existing changes. Each later phase adds its own tables: `recording_batches` in 1b, `recording_shares` and `recording_settings` in 4.

**Infrastructure:**

- R2 buckets `coderscreen-recordings` and `coderscreen-recordings-staging`, bound as `RECORDINGS_BUCKET`, defined in Terraform (`infra/r2.tf`) with a lifecycle rule that deletes `recordings/` objects after 3 years (the backstop). `pnpm infra:apply` must run before the PR merges, or the deploy fails on a missing bucket.
- The existing `coderscreen-assets` bucket is imported into Terraform too, and `coderscreen-assets-staging` (bound in the staging config but never created) is created.

**Exit criteria:**

- The core tests pass, and the package typechecks.
- The migration is applied in prod, and the buckets and lifecycle rule exist in both environments.

**Rollback:** revert the PR. Nothing reads the new tables or bucket yet.

## Phase 1a: Interview capture

Every room records to R2. The only visible change is the notice.

**Core:**

- `yjs-doc@1` kind: state is a `Y.Doc`, records are V2 updates, and `finalHash` hashes `Y.encodeStateAsUpdateV2` of a doc rebuilt from the replay (compare documents, not bytes, if the encoding turns out not to be stable).
- `RecordingWriter`: batching, rollover at 5 min or 256 KB, snapshot at rollover, idempotent flush, `ingest()`.

**API, new `apps/api/src/recording/`:**

- `ports/doSqlite.ts`: `PendingStore` on `ctx.storage.sql` (`rec_pending`, no secondary index).
- `ports/r2.ts`: sink and source, `put` with `onlyIf: { etagDoesNotMatch: '*' }`. Include a test that a second put returns `null`.
- `workflows/finalize.ts` (`RecordingFinalize`):
  - Load the segments and replay them.
  - Verify against the room's current state (the DO's `encodeState()` RPC already exists).
  - Run the `activity@1` and `ai@1` analyzers.
  - Write `index.json` and mark the recording `ready` or `incomplete`.
  - The recording id is the instance id.
- `workflows/delete.ts` (`RecordingDelete`): list and delete in batches of 1,000, one step per batch, then delete the rows.
- `wrangler.jsonc`: the `workflows` bindings for both environments.

**Room wiring (`room.do.ts`, `internal/AI.service.ts`, `internal/docStore.ts`):**

- Share the single alarm between export retries and the 2-hour idle check: `onAlarm` checks both conditions and re-arms if either is still waiting. Never overwrite an earlier alarm when scheduling.
- In `onLoad`: create or reopen the recording for this room, attach the `update` listener, and map `origin` to an actor through awareness.
- Record every update, AI streaming included. Yjs updates depend on earlier ones, so skipping the streaming updates would leave the replay unable to apply any later server edits. They repeat the growing answer, so gzip shrinks them well. AI prompts become timeline markers by watching `ai_chat_messages` during replay.
- A 1 s flush timer, plus flush on wake in `onLoad` and `onAlarm`.
- Finalize on `handleStatusUpdate('completed')`, and when the last connection has been gone for 2 hours.
- Deleting a room starts `RecordingDelete` for its R2 prefix; the row cascades.

**Candidate notice** (ships in this PR, so it's live exactly when recording is): "This session is recorded, including code edits, so the hiring team can review it."

- `GuestStartView`, under the join button.
- `RoomFooter`, until the interview ends. Returning guests and signed-in candidates skip the join screen, so without this they'd never see it.
- Before shipping: get the wording checked, decide whether a notice is enough or candidates must agree, and add a line to the privacy policy (the marketing app has no policy page today).

**Canary:** `canary/room.ts` checks that its room's recording reaches `ready` and replays to the document's state.

**Monitoring:** Sentry errors (fingerprinted) for a failed R2 write after retries, `incomplete` with the reason, and a failed Workflow.

**Exit criteria (one week in production):**

- Every finalized recording is `ready`, or `incomplete` with an understood cause that is then fixed.
- DO rows written per room-hour are within 2x of the estimate (~3,000), checked in the Cloudflare dashboard.
- The room's websocket message handling isn't measurably slower (spot-check Sentry traces for `webSocketMessage`).
- No new Sentry issues from rooms.

**Rollback:** revert the PR. Stored recordings stay.

## Phase 1b: Assessment capture

Every assessment attempt records.

**Core:** the `editor-texts@1` kind (already in phase 0): whole-text `set` records and single-range `edit` records, state per question and language. The browser records at `setCode` with a prefix/suffix diff, so the code editor, the written-answer textarea and "reset to starter" are all handled the same way, with no CodeMirror in the core.

**API:**

- `POST /assessments/:subId/take/recording`, authenticated with the candidate's submission token like every other `/take` route. It stamps `trust: client`, checks each record decodes as the stream's kind, creates the attempt's recording on first use and appends to `recording_batches`.
- No separate stream tokens yet. Signed stream tokens come with the first producer outside our own pages (a CLI, an agent hook).
- Server events written by the API (`trust: server`): `run` from `/take/run`, `submit_question` from `/take/submit-code`, `submit` from `/take/submit`. Practice runs aren't stored anywhere else.
- Every way an attempt ends goes through `enqueueFinalGrading`, so that's where `RecordingFinalize` starts. It builds segments from the batches (one writer per tab, each kept in `seq` order, then merged by time), verifies the last edited buffer of each question against its saved draft code, runs the events and editor analyzers, then deletes the batches.

**Web:**

- `useSessionRecorder` in `TakeAssessmentContext`. It records at `setCode` as a prefix/suffix diff against the previous text, so typing, the written-answer textarea and "reset to starter" all become `edit` records; loading a buffer becomes a `set`.
- Pastes come from the DOM `paste` event (size only). Also `visibilitychange` (blur and focus), question switch, language switch, reset. A `writerId` per tab.
- Batches go out every few seconds on their own request, and before submit. `beforeunload` uses `keepalive` with a 64 KB cap, and any overflow waits in `sessionStorage` for the next load.

**Candidate notice** (ships in this PR): a line in "How it works" on `AssessmentStartView`: "Your session is recorded, including your edits and when you leave this tab, so {organization name, or 'the hiring team'} can review how you worked."

**Canary:** `canary/assessment.ts` checks the recording reaches `ready` and replays to the saved code.

**Exit criteria (one week in production):**

- Every finalized recording is `ready`, or `incomplete` with an understood cause.
- Candidate requests (`/take/save`, `/take/run`) are no slower.
- No candidate-facing errors.

**Rollback:** revert the PR.

Phases 0 to 1b are feature work even though users don't see them. Doing them during the freeze buys about four weeks of recordings that would otherwise be lost.

## Phase 2: Interview player

Starts after the customer conversations. Use them to settle what the first screen shows.

**API:**

- `GET /recordings/:id`: the row, `streams` and `index.json`, after checking the recording belongs to the caller's org.
- `GET /recordings/:id/streams/:stream/segments/:seq`: streams the segment from R2, `Cache-Control: private, immutable`.
- `GET /rooms/:id/recording`: finds the room's recording by `room_id`.

**Core:** the reader (`stateAt(stream, t)`, marker merge, segment cache, prefetch).

**Web, new `apps/web/src/components/recording/`:**

- `usePlayer` (clock, seek, speed, idle compression, work sessions).
- `CodeView`: the read-only `CodeEditor`, a file tree built from the `fs` map, and a highlight on text added since the last frame.
- `MarkerTimeline`: runs, AI prompts, joins and leaves, idle gaps.
- `InterviewLayout`, mounted as a "Playback" section in `room/summary/InterviewerView.tsx`.
- Empty state for rooms from before recording started: "Recording started on {date}. Earlier interviews have no playback."
- PostHog events: playback opened, play, seek, speed, marker jump. These tell us what gets used before building more.

**Exit criteria:**

- Our own team uses it on real interviews.
- At least 3 customer teams have opened a playback.
- Opening a 1-hour recording shows the first frame in under 1 s on a normal connection.

## Phase 3: Assessment player and summary in lists

- `AssessmentLayout`: question tabs, written answers, markers for pastes (with size), time away from the tab, runs, question and language switches.
- `AssessmentSubmissionsTab`: summary columns (pastes, largest paste, time away, active time) read from `recordings.summary`, plus a "Playback" button per candidate.
- `incomplete` recordings show a plain note ("Part of this attempt wasn't recorded") and still play what exists.
- The wording is facts only, with no "suspicious" labels (open question 3 in the design doc).

**Exit criteria:** customers use the summary columns (PostHog), and nobody reports a summary that contradicts the playback.

## Phase 4: Sharing and retention

- **Share links**: a `recording_shares` row (token, expiry, created by, revoked at), a public read-only page that only shows the recording, and revoking from the room or submission page.
- **Retention**:
  - a per-org setting, default 12 months (open question 2), with `expires_at` set at finalize
  - a daily cron that starts `RecordingDelete` for expired recordings and runs the orphan sweep
- **Per-plan retention**, if we decide to gate it (open question 1), in `BillingPlanCard` and the billing limits.
- Re-check every marketing and pricing claim about recording against what shipped: the landing page, `comparisonConfig.ts`, `/live-interviews`, `BillingPlanCard`.

**Exit criteria:** share links work in a logged-out browser and stop working once revoked. The expiry job deletes from both R2 and Postgres, and the orphan sweep finds nothing on a second run.

## Phase 5+: Extensions (only when a customer asks)

Each is a new kind, producer, view or analyzer, with no core change (see "What a pivot would cost" in the design doc).

| Extension | Trigger | Pieces |
| --- | --- | --- |
| Terminal in playback | Reviewers ask "what did they run?" | `terminal@1`, tee in `publicRoom.routes.ts` `/terminal`, `TerminalView` |
| Take-homes | The take-home product is a go | Artifacts repos, `git-commits@1`, push-event consumer, `TakeHomeLayout`, candidate links |
| Candidate timeline | Teams want one place for a candidate | `CandidateLayout`, joining recordings through their owners |
| AI session summary | Reviewers want a summary before watching | An analyzer step using AI Gateway |
| Cross-org analytics | A question the Postgres `summary` can't answer | The finalize Workflow sends rows to Basin |
| Whiteboard, interviewer notes | Someone asks | An extra stream with its own access rule |

## Decisions needed, and when

| Decision | Needed before | Where it comes from |
| --- | --- | --- |
| Run phases 0 to 1b during the freeze, or wait for 2026-12-30 | Phase 0 | You (decided: start now) |
| What reviewers look at first (code, AI use, pastes) | Phase 2 | Customer conversations |
| Facts-only wording for integrity signals | Phase 3 | You |
| Default retention, gating by plan | Phase 4 | Customer conversations, pricing |
| Take-homes go or no-go | Phase 5 | Customer conversations |
