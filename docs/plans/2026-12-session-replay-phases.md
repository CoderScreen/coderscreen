# Session replay: phases

Status: draft for review, 2026-12-05
Owner: Kuba
Design: [2026-12-session-recording.md](./2026-12-session-recording.md). This doc only covers order, scope and when each phase counts as done.

## How the work is split

- **Each phase is one PR** (two at most) that can ship and be rolled back on its own.
- **Capture before the player.** Phases 0 to 1c record and verify but show nothing. Recording can't be added to past sessions, so it should start early. The player waits for what the customer conversations (until 2026-12-30) say reviewers want.
- **Every phase has exit criteria measured in production**, not "merged". The next phase starts when they hold.
- **One switch for capture**: `RECORDING_ORG_IDS` (comma-separated org ids, or `*`) per environment in `wrangler.jsonc`. Producers check it once when a recording would start. Turning it off stops new recordings and leaves stored ones readable.

## Overview

| Phase | What | Users see | Effort (focused days) | At ~5 h/week |
| --- | --- | --- | --- | --- |
| Fix | Durable Objects remove their alarm when wiped | No | Done | |
| 0 | Foundations: core package, tables, bucket, notice | Notice only | 1.5 | ~2 weeks |
| 1a | Interview capture | No | 2 | ~3 weeks |
| 1b | Assessment capture | No | 1.5 | ~2 weeks |
| 1c | Capture on for everyone | No | 0.25 + 2 weeks watching | |
| 2 | Interview player | Yes | 3 | ~5 weeks |
| 3 | Assessment player, summary in submission lists | Yes | 2 | ~3 weeks |
| 4 | Sharing links, retention | Yes | 2 | ~3 weeks |
| 5+ | Extensions (terminal, take-homes, candidate timeline, AI summary) | Yes | Each its own plan | |

```
Fix ─► 0 ─┬─► 1a ─┐
          └─► 1b ─┴─► 1c ─► 2 ─► 3 ─► 4 ─► 5+
```

1a and 1b only share phase 0, so they can be built in either order.

## Fix: Durable Objects remove their alarm when wiped

Done in this branch.

- `wipeStorage(storage)` in `apps/api/src/partykit/internal/docStore.ts` calls `deleteAlarm()` then `deleteAll()`.
- Used in `RoomServer` and `PrivateRoomServer`, both in `purge()` and in the `onLoad` path for a deleted room.
- Why: at our compatibility date (2025-06-01), `deleteAll()` leaves the alarm in place, so a pending export retry woke a deleted room's object, and `onLoad` threw "Room not found". Recording adds a second alarm user (`recordingIdle`), so this had to be right first.
- Test: `apps/api/test/wipeStorage.spec.ts`.

## Phase 0: Foundations

Nothing records yet. Everything after this builds on it.

**Core package `packages/recording`** (plain TypeScript, no Cloudflare, database or React imports):

- `format`: segment framing with lib0 (already a Yjs dependency), gzip through `CompressionStream`, `formatVersion = 1`.
- `model`: `Recording`, `StreamMeta`, `Actor` (`human | agent | system`), `Record`, `Marker`, `Trust` (`server | client | self_reported`).
- `ports`: the `PendingStore`, `SegmentSink` and `SegmentSource` interfaces, plus in-memory versions for tests.
- `kinds`: the `StreamKind` interface, the registry, and `events@1`.
- `analyzers`: the `Analyzer` interface and registry, no analyzers yet.
- `testing`: the contract suites every kind, `PendingStore` and sink must pass (see the design doc's "Testing").
- Package exports follow `packages/common` (source exports, no build step).

**Database** (drizzle migration `0005_recordings.sql`; migrate prod before merging, per the migrations process):

- `recording: 'rec'` in `Entities` (`packages/common/src/id.ts`).
- `packages/db/src/recording.db.ts`: `recordings`, `recording_links`, `recording_batches`, as specified in the design doc.

**Infrastructure:**

- R2 buckets `coderscreen-recordings` and `coderscreen-recordings-staging`, bound as `RECORDINGS_BUCKET`. A lifecycle rule on `recordings/` deletes objects after 3 years (the backstop).
- `RECORDING_ORG_IDS` var, empty in both environments.

**Candidate notice:**

- `GuestStartView` and `AssessmentStartView`: "This session is recorded, including edits and when you leave the tab, so the hiring team can review it."
- One line in the privacy policy (marketing site).

**Exit criteria:**

- The contract suites pass for `events@1` and the in-memory ports.
- The migration is applied in prod, and the bucket and lifecycle rule exist in both environments.
- The notice is live.

**Rollback:** nothing reads the new tables or bucket, so there's nothing to roll back.

## Phase 1a: Interview capture

Rooms record to R2 for orgs in `RECORDING_ORG_IDS`. Nobody sees anything.

**Core:**

- `yjs-doc@1` kind: state is a `Y.Doc`, records are V2 updates, and `finalHash` hashes `Y.encodeStateAsUpdateV2` of a doc rebuilt from the replay (compare documents, not bytes, if the encoding turns out not to be stable).
- `RecordingWriter`: batching, rollover at 5 min or 256 KB, snapshot at rollover, idempotent flush, `ingest()`.

**API, new `apps/api/src/recording/`:**

- `ports/doSqlite.ts`: `PendingStore` on `ctx.storage.sql` (`rec_pending`, no secondary index).
- `ports/r2.ts`: sink and source, `put` with `onlyIf: { etagDoesNotMatch: '*' }`. Include a test that a second put returns `null`.
- `links.ts`: `deleteForSubject`, the per-subject resolvers (`room` → org member), and `exists` checks for the sweep.
- `workflows/finalize.ts` (`RecordingFinalize`):
  - Load the segments and replay them.
  - Verify against the room's current state (the DO's `encodeState()` RPC already exists).
  - Run the `activity@1` and `ai@1` analyzers.
  - Write `index.json` and mark the recording `ready` or `incomplete`.
  - The recording id is the instance id.
- `workflows/delete.ts` (`RecordingDelete`): list and delete in batches of 1,000, one step per batch, then delete the rows.
- `wrangler.jsonc`: the `workflows` bindings for both environments.

**Room wiring (`room.do.ts`, `internal/AI.service.ts`, `internal/docStore.ts`):**

- An `Alarms` helper with named deadlines. Move `DocStore.scheduleExportRetry` onto it and add `recordingIdle`. Only call `setAlarm` when the earliest deadline changes.
- In `onLoad`, if the org is in `RECORDING_ORG_IDS`: create or reopen the recording (with links `room` and `candidate` where known), attach the `update` listener, and map `origin` to an actor through awareness.
- `updateStreamingMessage` runs in a transaction with origin `'ai-stream'`, and the recorder skips that origin. Record `ai_prompt` and `ai_answer` events.
- A 1 s flush timer, plus flush on wake in `onLoad` and `onAlarm`.
- Finalize on `handleStatusUpdate('completed')`, and when the last connection has been gone for 2 hours.
- `purge()` calls `deleteForSubject('room', id)`.

**Canary:** `canary/room.ts` checks that its room's recording reaches `ready` and replays to the document's state.

**Monitoring:** Sentry errors (fingerprinted) for a failed R2 write after retries, `incomplete` with the reason, and a failed Workflow.

**Exit criteria (one week on our own org and the canary):**

- Every finalized recording is `ready`, or `incomplete` with an understood cause that is then fixed.
- DO rows written per room-hour are within 2x of the estimate (~3,000), checked in the Cloudflare dashboard.
- The room's websocket message handling isn't measurably slower (spot-check Sentry traces for `webSocketMessage`).
- No new Sentry issues from rooms.

**Rollback:** remove the org from `RECORDING_ORG_IDS`. Stored recordings stay.

## Phase 1b: Assessment capture

Assessment attempts record for orgs in `RECORDING_ORG_IDS`.

**Core:** the `editor-texts@1` kind (CodeMirror `ChangeSet` JSON and full-text records, state per question and language, `finalHash` per question).

**API:**

- `recording/tokens.ts`: HMAC-signed stream tokens (`recordingId`, `stream`, `kind`, `trust`, `exp`), with a new secret `RECORDING_TOKEN_SECRET`.
- `POST /recordings/:id/streams/:stream/batches`: check the token, check the batch decodes as the token's kind, stamp the trust level, and append to `recording_batches` through the Postgres `PendingStore` (`ports/postgres.ts`).
- `candidateAssessment.routes.ts`:
  - `/take/start` creates the recording (links `assessmentSubmission` and `candidate`) and returns a token.
  - `/take/save` accepts an optional `recording` batch and calls `ingest()`, so there's no extra request.
  - `/take/run` writes a server `run` event.
  - `/take/submit` and the `expire-assessments` cron job start `RecordingFinalize`.
- Finalize for this kind builds segments from `recording_batches` (snapshot = starter code), verifies against `question_submissions.code`, runs the `pastes@1`, `focus@1` and `runs@1` analyzers, then deletes the batches.

**Web:**

- `useSessionRecorder` in `TakeAssessmentContext`, attached to `CodeEditorPanel` through `EditorView.updateListener`, encoding records with `packages/recording`.
- Written-answer textarea: full text at most once per second.
- Events: `visibilitychange`, question switch, language switch, reset. A `writerId` per tab.
- Batches go out with the existing debounced save. `beforeunload` uses `keepalive` with a 64 KB cap, and any overflow waits in `sessionStorage`.

**Canary:** `canary/assessment.ts` checks the recording reaches `ready` and replays to the saved code.

**Exit criteria (one week on our own org and the canary, plus a few real practice attempts):**

- Every finalized recording is `ready`, or `incomplete` with an understood cause.
- `/take/save` p95 latency is unchanged.
- No candidate-facing errors.

**Rollback:** the flag. The recorder does nothing without a token.

## Phase 1c: Capture on for everyone

- Before switching on: the candidate notice has been live since phase 0, and both canaries have been green for a week.
- Set `RECORDING_ORG_IDS=*` in production.
- Watch for two weeks:
  - DO rows written and R2 bytes against the design doc's cost table
  - The `incomplete` rate per kind
  - Batch inserts in Postgres

**Exit criteria:** cost within 2x of the estimate, `incomplete` below 1%, no new Sentry issues.

Phases 0 to 1c are where the feature freeze matters. They add no visible feature, but they are feature work. Doing them during the freeze buys about four weeks of recordings that would otherwise be lost. Otherwise, start on 2026-12-30.

## Phase 2: Interview player

Starts after the customer conversations. Use them to settle what the first screen shows.

**API:**

- `GET /recordings/:id`: the row, `streams` and `index.json`, after the link resolvers check access.
- `GET /recordings/:id/streams/:stream/segments/:seq`: streams the segment from R2, `Cache-Control: private, immutable`.
- `GET /rooms/:id/recording`: finds the room's recording through `recording_links`.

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
| Candidate timeline | Teams want one place for a candidate | `CandidateLayout` over `recording_links` |
| AI session summary | Reviewers want a summary before watching | An analyzer step using AI Gateway |
| Cross-org analytics | A question the Postgres `summary` can't answer | The finalize Workflow sends rows to Basin |
| Whiteboard, interviewer notes | Someone asks | An extra stream, or a linked recording with its own access rule |

## Decisions needed, and when

| Decision | Needed before | Where it comes from |
| --- | --- | --- |
| Run phases 0 to 1c during the freeze, or wait for 2026-12-30 | Phase 0 | You |
| What reviewers look at first (code, AI use, pastes) | Phase 2 | Customer conversations |
| Facts-only wording for integrity signals | Phase 3 | You |
| Default retention, gating by plan | Phase 4 | Customer conversations, pricing |
| Take-homes go or no-go | Phase 5 | Customer conversations |
