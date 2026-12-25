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

Every room records to R2. Candidates agree to it when they join; nobody can watch a recording yet.

**`apps/api/src/recording/`:**

- `recorder.ts` (`LiveRecorder`): runs inside the room's Durable Object. Buffers records for 1 s, writes them to the object's SQLite, and rolls a segment to R2 at 5 min or 256 KB. The rows a segment covers are stored before the upload, so a crash halfway writes the same segment again. Errors are reported and never reach the interview.
- `objects.ts`: a recording's files in R2. Writing a segment twice is safe, because it's rebuilt from the same records, so there's no conditional put.
- `finalize.ts` (`RecordingFinalizeWorkflow`): replays every stream from R2, compares the result with the room's document at the last record, runs the analyzers, writes `index.json`, and marks the recording `ready` or `incomplete`. Its instance id is the recording id plus the run number, since a recording can be finished more than once.
- `analyzers.ts`: who took part, code runs, AI prompts, and how much each person typed.
- `sweep.ts`: daily. Deletes R2 files whose recording row is gone, and restarts finalizes that got stuck. Deleting a room deletes its files right away, so there's no separate delete Workflow.

**Room wiring (`room.do.ts`):**

- Two streams: `doc` (every Yjs update, AI streaming included) and `events` (joins and leaves). Edits are credited to the person behind the connection, which is kept on the connection so it survives hibernation.
- The recorder flushes before the document is saved, so the saved document never has a change the recording is missing.
- A recording is finished when the interview ends, or once everyone has been gone for 2 hours. If people come back, it carries on and is finished again.
- Export retries and the 2-hour check share the room's single alarm. `onAlarm` runs both and sets it again if the time hasn't come.

**Consent:**

- `GuestStartView` says that joining means agreeing to be recorded, with a link to the privacy policy. It's asked once per room: returning guests now see the join screen for each new interview, with their name filled in.
- `RoomFooter` tells everyone in the room until the interview ends. Signed-in people skip the join screen, so it's the only place they're told.
- Privacy policy at coderscreen.com/privacy, linked from the site footer.

**Canary:** `canary/room.ts` ends its interview and checks that the recording becomes `ready`.

**Monitoring:** Sentry errors for failed starts, uploads and finalizes, and a warning for each `incomplete` recording.

**Exit criteria (one week in production):**

- Every finalized recording is `ready`, or `incomplete` with an understood cause that is then fixed.
- DO rows written per room-hour are within 2x of the estimate (~3,000), checked in the Cloudflare dashboard.
- The room's websocket message handling isn't measurably slower (spot-check Sentry traces for `webSocketMessage`).
- No new Sentry issues from rooms.

**Rollback:** revert the PR. Stored recordings stay.

## Phase 1b: Assessment capture

Attempts are recorded when the candidate agreed to it on the start screen.

**Web:**

- `lib/sessionRecorder.ts` (`SessionRecorder`): keeps the last text of every answer and records the difference (`edit`), or the whole text the first time (`set`). It's fed from the answer buffers in `TakeAssessmentContext`, so typing, resets, restored and written answers are covered the same way. A batch goes out every 5 s and is retried until it arrives; order doesn't matter. Huge pastes are split so they always fit. If the server ever rejects a batch, the next change sends the full text again instead of stopping.
- `lib/useSessionRecorder.ts`: tab switches (`visibilitychange`), pastes (length only) and page loads. Batches are sent with `keepalive`, and anything unsent goes out again when the page is hidden or closed, or the attempt is submitted.
- Question and language switches and resets are recorded where they happen.

**API (`apps/api/src/recording/assessment.ts`):**

- `POST /assessments/:subId/take/recording`: same token as the other `/take` routes, up to 2 MB and 120 requests a minute per attempt. Every record is validated, and the page can't report test runs or submits. Batches are accepted until 1 minute after the attempt ends.
- Batches wait in `recording_batches` (migration `0006`), at most 6,000 and 20 million characters per attempt.
- `batches.ts` reads them back in the order things happened, a page at a time, so a long attempt never has to fit in memory. Each tab's clock gets one correction: the smallest gap seen between its sending and our receiving.
- Three streams: `editor` and `events` from the page (`trust: client`), and `server` for test runs and submits (`trust: server`). A run is noted when it starts and gets its result later, so one that outlasts the attempt is still there.
- When the attempt is submitted or runs out of time, `RecordingFinalizeWorkflow` waits 75 s for late batches, builds every segment from the batches, checks it, and deletes the batches along with saving the result. The daily sweep starts it for attempts that were missed, and for ones without a time limit after a week without changes. A finished recording doesn't take new data.
- Each tab is its own writer. When two tabs take turns on one question, each turn starts from the full text that tab was showing.

**Check:** the code autosave kept for each question must appear in the recording at some point. Not necessarily at the end, because edits in the last seconds can be recorded after the final save. Missing batches are reported too.

**Summary:** pastes (count, total and largest), how often and how long none of the assessment's tabs was showing (including leaving for good), test runs, submits, and active time per question.

**Consent:** the start screen says that starting means agreeing, and the page sends `agreedToRecording` with the start request. That creates the recording, and without one nothing is stored, so attempts already under way when this ships aren't recorded. The privacy policy covers assessments.

**Canary:** `canary/assessment.ts` records its attempt and checks that the recording becomes `ready`.

**Exit criteria (one week in production):**

- Every finalized recording is `ready`, or `incomplete` with an understood cause.
- Candidate requests (`/take/save`, `/take/run`) are no slower.
- No candidate-facing errors.

**Rollback:** revert the PR.

Phases 0 to 1b are feature work even though users don't see them. Doing them during the freeze buys about four weeks of recordings that would otherwise be lost.

## Phase 2: Interview player

**API:**

- `GET /rooms/recorded`: ids of the org's rooms that can be played back, for the interviews list.
- `GET /rooms/:id/recording`: the recording's status, `streams` and `index.json`, or null for a room that was never recorded.
- `GET /recordings/:id/streams/:stream/segments/:seq`: one segment, after checking the recording belongs to the caller's org.

**Replay, `apps/web/src/lib/recording/`** (no React):

- `segments.ts` downloads the whole recording up front. An hour is a few hundred KB, and having all of it makes every jump instant.
- `timeline.ts` maps real time to the player's timeline, with long pauses cut to a second. Rooms are often opened hours before the interview.
- `player.ts` is the clock: play, seek, speed, skipping pauses. Phase 3 uses it as is.
- `roomReplay.ts` rebuilds the room at any moment and tracks who just typed what.

**Web, `apps/web/src/components/recording/`**, on its own page at `/room/:id/playback`:

- `PlaybackControls`, `PlaybackTimeline`, `MomentList` and `PlaybackEditor` know nothing about interviews, so phase 3 reuses them.
- `RoomPlayer` and `RoomPanels` are the interview layout: files, code, output, AI chat, instructions, whiteboard.
- Opened from the interviews list and from a finished room.
- Messages for interviews that weren't recorded, are still being prepared, failed, or have parts missing.
- PostHog events: `recording_opened`, `recording_played`, `recording_speed_changed`, `recording_moment_jumped`. These tell us what gets used before building more.

Not in the recording: the live preview (React, Vue, Svelte) and the terminal.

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
  - the daily sweep also deletes expired recordings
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
