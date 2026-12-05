# Session recording: interviews, assessments, and whatever comes next

Status: draft for review, 2026-12-02
Owner: Kuba

## Goal

A reviewer opens a finished interview or assessment and watches the code being written: scrub to any moment, speed it up, skip idle time, and jump straight to the moments that matter (pastes, code runs, tab switches, AI prompts). They can then share it with a colleague who wasn't in the room.

We already sell this. "Interview Playback" is listed on every plan in `BillingPlanCard.tsx`, the landing page says "Session recording: Replay any interview and share it with your team" (`LandingUseCases.tsx:41`), and every comparison page in `comparisonConfig.ts` ticks "Interview Recording". None of it exists yet.

The product around it may change: take-homes are likely, and how candidates use agents is moving fast. So the second goal is that **recording is a small core with plug-in pieces**. A new product, a new source of data, or a new way to review it should mean adding a piece, not changing the core or migrating stored recordings.

Non-goals for now: video or screen capture, audio, recording the whiteboard, live cursors, AI summaries of a session.

## Decisions

1. **Record edits, not pixels.** Store a timestamped log of changes and rebuild the state at any moment in the browser. It is about 1000x smaller than video, can be searched, can be analyzed, and looks sharp at any size.
2. **Capture ships before the player.** History can't be added to sessions that have already happened, so every week without capture is lost. Capture is small and nobody sees it. The player waits until the customer conversations (until 2026-12-30) tell us what reviewers want.
3. **Segments with snapshots from day one.** A stream is a list of independent ~5 minute segments in R2, each starting with a snapshot. This is what lets it scale, and it costs about the same to build as one file per session.
4. **Every recording is checked.** At finalize, replaying each stream must reproduce the saved final state. If it doesn't, the recording is `incomplete` and the mismatch goes to Sentry. We never show a replay that ends somewhere other than where the candidate actually ended.
5. **A recording is a set of streams.** Each source (editor, terminal, agent, git, later the whiteboard) writes its own stream, and the player merges them by time.
6. **Actors can be people, agents or the system.** Every record says who made it, and an actor has a `kind` (`human`, `agent`, `system`).
7. **Trust is set by how data arrived, never by the data.** `server` means we saw it happen. `client` means a browser app we serve reported it. `self_reported` means it came from the candidate's machine. The ingest path stamps it, so a client can't claim more trust than it has.
8. **The core knows nothing about rooms, assessments or take-homes.** It knows recordings, streams, actors and records. Products attach to it through links and plug-ins (see "Architecture").
9. **Raw records are the only source of truth.** Summaries, timeline indexes and anything else derived can be thrown away and rebuilt from the segments. A new question about old sessions is a backfill, not a migration.

## What we have today (measured 2026-12-02, prod, read-only)

### Interviews

- `RoomServer` (`apps/api/src/partykit/room.do.ts`) is a y-partyserver Durable Object backed by SQLite. Every edit, file operation, code run (`executionHistory`) and AI message (`ai_chat_messages`) is a Yjs update.
- `DocStore.save` overwrites a single snapshot (`encodeStateAsUpdateV2`) after edits (5s debounce), and Postgres gets a copy every 5 min. y-partyserver creates the doc with `gc: true`, so deleted text is thrown away and **past states can't be rebuilt from what we store**.
- Updates from a browser arrive with `origin = connection` (y-partyserver passes the connection to `readSyncMessage`), so each edit can be attributed to a person.
- Document sizes across 618 rooms: p50 3 KB, p90 27 KB, p99 96 KB, max 145 KB. The 1.5 MB "Large room document" Sentry warning has never fired.
- The largest documents are mostly tombstones (one had 6,621 of 6,655 items deleted) plus AI chat (up to 73 KB).
- **386 of 618 rooms are still `active`.** Most interviews are never formally ended, so finalizing can't depend on the "End interview" button.
- Interviewer notes live in a separate DO (`privateRoom.do.ts`). The whiteboard is a tldraw DO (`whiteboard.do.ts`) with its own R2 bucket. The terminal is a websocket proxied through `publicRoom.routes.ts` `/terminal` to the sandbox.
- The production canary (`src/canary/room.ts`) edits a real room through `applyUpdate`.

### Assessments

- No Yjs. `TakeAssessmentContext` keeps the code per question in React state and saves the whole text after 3s (`AUTO_SAVE_DELAY`) to `question_submissions.code`.
- Editor: the shared `CodeEditor` component (CodeMirror). Written answers use a plain `<textarea>` (`AssessmentCodingView.tsx:172`).
- Code size: p99 5.5 KB, max 5.5 KB across 724 rows (171 submitted).
- Practice runs (`AssessmentCodeRun.service.ts` `runTestCases`) are **not stored**. Only final grading writes `testCaseResult`.

### Simulated recording size

| Scenario | Raw log | Notes |
| --- | --- | --- |
| Heavy hour of pair programming, 20k keystrokes | 480 KB per keystroke, 388 KB in 1s batches | Fine |
| One 4 KB AI answer streamed at 250 ms | 167 KB | 35x its final size, because `updateStreamingMessage` replaces the whole message every tick |

AI streaming must be kept out of the log (see "Interviews").

## Architecture: a small core and plug-ins

```
 producers (in the apps)                core (packages/recording)                 consumers (in the apps)
 ───────────────────────                ─────────────────────────                 ───────────────────────
 RoomServer DO      ─┐                  format     segment encode/decode           player core + views
 assessment browser ─┤   batches        model      Recording, Stream, Actor,  ──►  layouts per product
 terminal proxy     ─┼──► ingest() ──►             Record                          analyzers (summary)
 git push handler   ─┤                  kinds      StreamKind registry              exports, API, MCP
 (future: CLI, agents)┘                 writer     batching, rollover, finalize
                                        reader     seek, stateAt(t), merge streams
                                        ports      PendingStore, SegmentSink,
                                                   SegmentSource (interfaces only)
```

### The core package: `packages/recording`

Plain TypeScript with no Cloudflare, database or React imports, so the same code runs in the Worker, the Durable Objects, the browser and Node (scripts, tests, a future CLI). It follows the pattern of `packages/common`.

| Module | What it owns |
| --- | --- |
| `format` | Segment framing, gzip, `formatVersion`, reading every version ever written |
| `model` | Types: `Recording`, `StreamMeta`, `Actor`, `Record`, `Marker` |
| `kinds` | The `StreamKind` interface and a registry (a plain map). Each kind is its own file |
| `writer` | Batching, segment rollover with snapshots, idempotent flush, finalize and verify. Talks only to ports |
| `reader` | Load index, fetch segments, `stateAt(stream, t)`, merge markers across streams. Talks only to ports |
| `ports` | Interfaces: `PendingStore` (append, list and delete batches), `SegmentSink` (put segment), `SegmentSource` (get segment or index) |
| `analyzers` | The `Analyzer` interface and registry |

### Extension point 1: stream kinds

A `StreamKind` is everything the system knows about one type of data. Writer, reader, verifier and player all go through it.

```ts
interface StreamKind<State, Rec> {
  id: string;                                   // 'yjs-doc@1'
  emptyState(): State;
  encodeSnapshot(s: State): Uint8Array;
  decodeSnapshot(b: Uint8Array): State;
  encodeRecord(r: Rec): Uint8Array;
  decodeRecord(b: Uint8Array): Rec;
  apply(s: State, r: Rec, actor: Actor): State;  // pure for value states, in place for Y.Doc
  markers?(r: Rec, actor: Actor): Marker[];      // timeline marks this record produces
  finalHash(s: State): string;                   // compared with the product's saved state
}
```

| Kind | State | Records | Used by | When |
| --- | --- | --- | --- | --- |
| `events@1` | none | JSON markers (`join`, `run`, `paste`, `blur`, `note`, ...) | Every product | v1 |
| `yjs-doc@1` | `Y.Doc` | Yjs updates (V2) | Interviews | v1 |
| `editor-texts@1` | Text per question and language | CodeMirror `ChangeSet` JSON, or full text for the written-answer textarea | Assessments | v1 |
| `git-commits@1` | Commit graph (sha, parents, tree id) | `{sha, parents, message, authoredAt, pushedAt}` | Take-homes | With take-homes |
| `terminal@1` | none, or the last screen | Terminal bytes, input or output | Rooms, take-homes | When asked for |
| `agent@1` | Conversation so far | `message`, `tool_call`, `tool_result` | Our AI, hosted or local agents | If we go there |
| `file-tree@1` | `{path: sha256}` | File patches, contents in a blob store | Local capture, big projects | If we go there |

Record type numbers are scoped to a kind, so adding a kind never touches the others. The segment header carries the kind id, so a reader always knows how to decode what it fetched.

### Extension point 2: producers

A producer is whatever turns activity in a product into records of a kind: a Yjs `update` listener, a CodeMirror update listener, a websocket tee, a git push handler. Producers live in the apps, not in the core. All of them end at the same `ingest(recordingId, stream, writerId, seq, batch)` call:

- **Server-side producers** (the room DO, the terminal proxy, the run service) call it directly with `trust: server`.
- **Remote producers** (the assessment page, a future CLI or agent hook) post to one endpoint, `POST /recordings/:id/streams/:stream/batches`, with a **stream token**: a short-lived signed token naming the recording, the stream, the kind and the trust level. The product issues it (for example when an assessment starts). The endpoint checks the token, checks the batch decodes as that kind, and stamps the trust level from the token.

New producers need a token and a kind. They never need a new endpoint or table.

### Extension point 3: storage ports

| Port | v1 implementations | Later |
| --- | --- | --- |
| `PendingStore` | DO SQLite (rooms), Postgres `recording_batches` (remote producers) | A DO per recording, if Postgres inserts grow too large (see "Long-term scaling") |
| `SegmentSink` / `SegmentSource` | R2 `RECORDINGS_BUCKET` | R2 Infrequent Access, another store if ever needed |
| Tests | In-memory versions of all three | |

The writer is the same code whichever store is behind it. Moving assessments from Postgres to a Durable Object is a change of implementation, not of design.

### Extension point 4: analyzers

```ts
interface Analyzer { id: string; version: number; streams: string[];   // kind ids it reads
                     run(input: ReaderForRecording): Promise<unknown>; }
```

`summary` is stored as `{ [analyzerId]: { version, data } }`. Each analyzer runs as its own step of the finalize Workflow. A new analyzer, or a new version of one, is backfilled by starting a `RecordingBackfill` Workflow over old recording ids. The rest of the summary isn't touched.

### Extension point 5: views and layouts (player)

- **Player core** (no UI): a clock, `seek(t)`, playback speed, idle compression, work-session chapters, and markers merged across streams. Built on `reader`.
- **Stream views**, one per kind: `CodeView` (`yjs-doc`, `editor-texts`), `TerminalView`, `CommitListView` and `DiffView`, `AgentConversationView`, `MarkerTimeline` (`events` and every kind's markers). A view receives `stateAt(t)` for its stream and nothing else.
- **Layouts** decide which views appear and where: `InterviewLayout`, `AssessmentLayout`, later `TakeHomeLayout`. A product change that only affects review is a new layout.

### Linking recordings to products

`recordings` has no columns for rooms or submissions. A separate table links them:

`recording_links (recording_id, subject_kind, subject_id, organization_id, role)`, for example `('room', room_id, 'primary')` or `('candidate', candidate_id, 'context')`.

- One recording can belong to several things (the room, the candidate, a future hiring pipeline), and one candidate can gather recordings from an assessment, a take-home and the follow-up interview into a single timeline.
- **Access** goes through a resolver per `subject_kind` (`canView(user, subjectId)`), registered by each product. A recording is visible if any primary link allows it.
- **Deletion**: products call `recordings.deleteForSubject(kind, id)` from their existing delete paths (`Room.service` already purges DOs there). This gives up the FK cascade, so a daily sweep finds links whose subject no longer exists (each product registers an `exists(ids)` check) and deletes those recordings too. The `organization_id` FK still cascades on org deletion, and the R2 prefix starts with the org id. R2 has no delete-by-prefix, so the R2 side of any deletion is a `RecordingDelete` Workflow that lists and deletes in batches of 1,000 keys (deletes are free), one step per batch, so a large org deletion survives restarts.

### Contracts that keep this composable

- **Append-only.** Segments are never edited. Compaction or re-encoding writes new segments under a new format version and switches the index.
- **Unknown is skipped, not fatal.** A reader that meets a kind, record type or analyzer it doesn't know shows the rest and reports it. Old players keep working on new recordings.
- **Everything is versioned:** the segment format, each kind (`@1`), each analyzer. Readers keep every old version. Nothing stored is ever migrated in place.
- **A kind's code runs everywhere.** No platform APIs inside kinds, so the server, the browser and a CLI decode alike.
- **Contract tests per extension point** (see "Testing"). A new kind or store is done when it passes the shared suite.

### What we deliberately don't build

- No plugin loading at runtime, no event bus, no separate service. Registries are TypeScript maps, and everything ships in the same deploys as today.
- No kinds, views or analyzers before a product needs them. The table above lists them so the format leaves room, not as work to do.
- No generic query language over recordings. Summaries in Postgres answer list and filter questions.

### What a pivot would cost

| If we... | New pieces | Core change |
| --- | --- | --- |
| Add take-homes (repo in, repo out) | `git-commits` kind, push-handler producer, `TakeHomeLayout`, a link kind | None |
| Record the room terminal | `terminal` kind, websocket tee producer, `TerminalView` | None |
| Host an agent in the sandbox | `agent` kind, hook producer, `AgentConversationView`, analyzer | None |
| Ship a local capture CLI | `file-tree` kind, CLI reusing `packages/recording`, stream tokens | None |
| Show one timeline per candidate | `CandidateLayout` over linked recordings | None |
| Add AI summaries of sessions | An analyzer | None |
| Move off R2 or Postgres for batches | Another port implementation | None |
| Stop recording entirely | Remove producers. Stored recordings stay readable | None |

## Recording model

### Postgres

`recordings`, one row per recording, the index for lists, permissions and retention:

| Column | Notes |
| --- | --- |
| `id` | `rec_...` |
| `organization_id` | FK, cascades on org deletion |
| `label` | Free text for humans and logs (`interview`, `assessment`). Nothing branches on it |
| `status` | `recording`, `finalizing`, `ready`, `incomplete`, `failed` |
| `streams` | jsonb: `[{name, kind, trust, actors, segmentCount, bytes, firstMs, lastMs, finalHash}]` |
| `started_at`, `ended_at`, `active_ms` | `active_ms` excludes idle gaps |
| `summary` | jsonb keyed by analyzer id and version |
| `expires_at` | From the org's retention setting |

`recording_links` as described above. `recording_batches (recording_id, stream, writer_id, seq, received_at, trust, records bytea)`, primary key on `(recording_id, stream, writer_id, seq)` so retries are idempotent: the Postgres `PendingStore`.

### R2

- Segments: `recordings/v1/{orgId}/{recordingId}/{stream}/{seq:06}.seg`
- Timeline index, written at finalize and rebuildable: `recordings/v1/{orgId}/{recordingId}/index.json` (segment time ranges per stream, merged markers, work sessions)
- Future blobs, if a kind needs them: `recordings/blobs/{orgId}/{sha256}`

A segment is gzip-compressed (`CompressionStream` works in Workers and browsers) binary, framed with lib0 encoding:

```
header:   varUint formatVersion, varString kindId, varString stream, varUint startMs (epoch),
          varString meta (json: trust, actors [{id, kind, name, role, model?}])
snapshot: varUint8Array  (kind.encodeSnapshot of the state at segment start)
records:  repeated { varUint dtMs, varUint type, varUint actor, varUint8Array payload }
```

Segments roll over after 5 minutes or 256 KB, whichever comes first. Every segment can be decoded on its own, so seeking fetches one segment.

### Status lifecycle

```
recording ──(session ends or goes idle)──► finalizing ──(verified)──► ready
                                                     └─(mismatch)───► incomplete
     ▲                                                └─(error)─────► failed (retried)
     └──────────(new activity)──────────────── ready
```

New activity on a finished recording (a reopened room) appends segments and goes back to `recording`.

## Interviews

Producer in `RoomServer`, writing a `yjs-doc@1` stream `doc` and an `events@1` stream `events`, with the DO SQLite `PendingStore`.

1. **Listen.** In `onLoad`: `this.document.on('update', (update, origin) => writer.add('doc', update, actorFor(origin)))`. `actorFor` maps a `Connection` to the user in awareness (the state `handleUserJoin` reads). Server-made changes get the `system` actor.
2. **Skip AI streaming.** Give `updateStreamingMessage` its own transaction origin (`'ai-stream'`) and drop those updates. The finished message is written in a normal transaction and is recorded once. Record `ai_prompt` and `ai_answer` events for the timeline. If we later want the full agent view, the AI service becomes an `agent@1` producer.
3. **Batch.** One row per second of activity in a DO SQLite table `rec_pending(seq INTEGER PRIMARY KEY, stream, ts, records BLOB)` through `ctx.storage.sql`. Each row holds individually timestamped records (no `mergeUpdates`, which would lose keystroke timing). No secondary indexes, because every index row is billed as a write. The pending flush timer keeps the object awake until the batch lands, so hibernation can't drop it.
4. **Roll segments.** At 5 minutes or 256 KB: build the segment (the snapshot is the state at the previous rollover, kept in DO storage), write it to R2 with `put(key, body, { onlyIf: { etagDoesNotMatch: '*' } })` (write only if absent; `null` back means it already exists), update `recordings.streams`, then delete the pending rows. R2 is written first and the write is conditional, so a crash at worst retries a write that turns into a no-op. Add a test that `etagDoesNotMatch: '*'` behaves this way on the binding; the docs only confirm it for the S3 API.
5. **Finalize** on `handleStatusUpdate('completed')`, or **when idle**: the last connection leaves and nobody returns for 2 hours, which covers the 62% of rooms that are never ended. Flush, set `finalizing`, and start the `RecordingFinalize` Workflow with the recording id as the instance id (a duplicate start throws `instance.already_exists`, so it can't run twice). Its steps: verify (`finalHash` of the replay against the stored document), one step per analyzer, write the index, mark `ready`. Each step retries on its own. Steps pass R2 keys, never data (1 MiB limit per step result).
6. **One alarm per DO.** `DocStore.scheduleExportRetry` already uses the single alarm, and Cloudflare still allows only one per object. Add an `Alarms` helper with named deadlines (`exportRetry`, `recordingIdle`) that always sets the alarm to the earliest and dispatches in `onAlarm`. This is the pattern the docs recommend; a Workflow `step.sleep` can't be reset when activity resumes. Each `setAlarm` counts as a row written, so only call it when the earliest deadline changes.
7. **Flush on wake.** A pending flush timer keeps the DO awake, but it doesn't survive eviction or a deploy. The pending rows are already in SQLite, so `onLoad` and `onAlarm` check for rows older than the rollover window and roll them.
8. **Purge.** `purge()` calls `recordings.deleteForSubject('room', id)`. Storage is wiped with `wipeStorage()` (`internal/docStore.ts`), which also deletes the alarm: at our compatibility date (2025-06-01) `deleteAll()` leaves it in place. Fixed ahead of this work.

Edge cases:

- **Offline edits** arrive as one update with the arrival time. Acceptable, and rare.
- **Rooms that existed before shipping** start their replay at the first snapshot.
- **Canary rooms** are recorded, and the canary checks a `ready` recording replays to the document's state. This covers the recorder in production and reports to Sentry like the other checks.
- **Interviewer notes** are never written into the room's recording. If we ever record them, it's a separate recording linked to the room with an interviewer-only access rule.
- **`Date.now()` in Workers** only advances across I/O. Each update is its own websocket message, so timestamps are accurate to the message.

## Assessments

Remote producer in the browser, writing an `editor-texts@1` stream `editor` and an `events@1` stream `events` through the ingest endpoint, with the Postgres `PendingStore`.

1. **Stream token** issued when the attempt starts, `trust: client`.
2. **Recorder** (`useSessionRecorder`), attached through a CodeMirror `EditorView.updateListener` in `CodeEditorPanel`. It encodes records with `packages/recording` in the browser: `ChangeSet.toJSON()` plus question and language, with `paste: tr.isUserEvent('input.paste')` and the paste size.
3. **Events**: question switch, language switch, reset to starter, `visibilitychange` (blur and focus with duration), and a `writerId` per tab. Two tabs writing at once shows up as two writers.
4. **Written answers**: full-text records for the textarea, throttled to 1 per second.
5. **Transport**: piggyback on the existing save. `flushDirty` already sends the code. The save route also accepts `{ stream, writerId, seq, batch }` and calls `ingest()`, so there's no extra request. The `beforeunload` flush uses `fetch(..., { keepalive: true })` (64 KB limit, so cap the batch and keep any overflow in `sessionStorage`).
6. **Server events**: `runTestCases` writes a `run` event (passed and failed counts) with `trust: server`, since practice runs aren't stored anywhere today.
7. **Finalize** on submit or expiry through the same `RecordingFinalize` Workflow: build segments from `recording_batches` (snapshot = starter code), verify against `question_submissions.code`, run analyzers, write the index, set `ready`, delete the batches. Gaps in `seq` or a final text mismatch make it `incomplete` with the reason. The UI marks client data as a review aid, not evidence.

## Take-homes (when we build them)

The plan we like is **repo in, repo out, then a live walkthrough**: the team supplies a starter repo, the candidate works on their own machine with whatever tools and agents the team allows, hands in a repo (`git push` to a repo we host per candidate, or a zip), adds a short note on approach and AI use, and the follow-up interview opens a room with their code already loaded.

Repos are hosted on **Cloudflare Artifacts** (Git-compatible storage on Workers, open beta, Workers Paid only):

- Each take-home has a template repo. Each candidate gets `template.fork('cand-...')`, plus a write token with a TTL matching the deadline (`repo.createToken('write', ttl)`) for `git clone` and `git push`. Revoke it at the deadline.
- Pushes arrive as `cf.artifacts.repo.pushed` events through a Queues event subscription, with `ref`, `before`, `after` and the commits. **To check first:** the docs list push events only for per-repo subscriptions, which would mean one subscription per candidate. If that's how it works, use a per-repo subscription created at fork time, or poll `repo.log()` at the deadline.
- The binding reads commits, trees and files but has no diff, so `DiffView` compares trees itself (or uses isomorphic-git in the Worker).
- Limits that matter: 1 GB per repo, 32 MiB per file, 64 MiB per push. Pricing: 10k operations and 1 GB-month included, then $0.15 per 1,000 operations and $0.50/GB-month.

On the recording side this is all plug-ins:

- A `git-commits@1` stream written by the push-event consumer. Push time is something we observed (`server`). Commit contents and author dates come from the candidate's machine and are marked `self_reported`.
- The note and the submit go into the `events` stream.
- The follow-up interview is a normal room recording. Both are linked to the candidate (`recording_links` with `subject_kind = 'candidate'`), so a `CandidateLayout` can show the take-home and the walkthrough together.
- `TakeHomeLayout`: commit list, a diff between any two points, the note, test results.

No CLI, no browser IDE for take-homes, no agent transcript import at first. If customers want more, each option is a row in "What a pivot would cost". Two dependencies outside recording only matter for an in-browser take-home: `DocStore` saves the whole document as one value (Durable Object values max out at 2 MiB), and the sandbox container doesn't keep installed dependencies between days.

## Player

- Player core, stream views and layouts as described in "Architecture". v1 builds `CodeView`, `MarkerTimeline`, `InterviewLayout` and `AssessmentLayout`.
- Seeking: load `index.json`, fetch the one segment holding `t` per visible stream, apply its snapshot, then its records up to `t`. Prefetch the next segment while playing. Cache decoded segments.
- UI: read-only `CodeEditor` with a file tree (interviews) or question tabs (assessments), a timeline with markers, 1x/2x/4x/8x speed, "skip idle" that compresses gaps over 20s, a highlight on text added since the last frame, colors per actor matching the live cursors, and keyboard shortcuts (space, arrows for 5s, `n` and `p` for markers).
- Where: a "Playback" tab in `room/summary/InterviewerView.tsx`, and a "Playback" button per candidate in `AssessmentSubmissionsTab`.
- If decoding long sessions gets slow, move the reader into a Web Worker. Views only receive state, so nothing else changes.

## Access, privacy and retention

- **Who can watch**: decided by the link resolvers. v1: members of the owning org. Segments are streamed through the API (`GET /recordings/:id/streams/:stream/segments/:seq`), never from public R2 URLs.
- **Sharing outside the org** (later): a signed link with an expiry, stored as a row so it can be revoked.
- **Candidate notice**: keystroke-level recording is personal data. Add a line to `GuestStartView` and `AssessmentStartView` ("This session is recorded, including edits and when you leave the tab, so the hiring team can review it"), and to the privacy policy. Ship it before capture.
- **Candidates never see recordings** in v1.
- **Retention**: per-org setting, default 12 months (open question). A daily job in `jobs.ts` deletes expired recordings and runs the orphan sweep. An R2 lifecycle rule (3 years) is the backstop.

## Derived data (v1 analyzers)

| Analyzer | Output |
| --- | --- |
| `activity@1` | Active time, idle time, work sessions, time per question |
| `pastes@1` | Number of pastes, largest paste, timestamps |
| `focus@1` | Time away from the tab, number of switches |
| `runs@1` | Number of runs, time to the first passing run |
| `authorship@1` | Share of the final code per actor (people, agents, system) |
| `ai@1` | Number of AI prompts (interviews) |

These are facts with no verdicts. Lists and filters read them from `summary` without opening R2.

## Cloudflare products (checked against the docs, 2026-12-02)

| Product | Use | Where |
| --- | --- | --- |
| Durable Object SQLite | **Now** | Hot buffer for room batches (`rec_pending`). 10 GB per object, 8 MB per row. Writes, deletes, index rows and `setAlarm` are all billed as rows written. Still one alarm per object |
| R2 | **Now** | Segments and indexes. `onlyIf` conditional puts for write-once segments, single-range reads. No delete-by-prefix (list and delete in batches of 1,000). A lifecycle rule on `recordings/` (delete after 3 years) is the backstop |
| Workflows | **Now**, instead of a Queue consumer | `RecordingFinalize` (verify, analyzers, index, mark ready), `RecordingDelete`, `RecordingBackfill`. Started from the DO or Worker with the recording id as the instance id. GA. 500k steps a month included, about 5 steps per recording |
| Cron Triggers | **Now** (already configured) | Daily retention expiry and orphan sweep, which start `RecordingDelete` instances |
| Artifacts | **With take-homes** | One repo per candidate, push events, see "Take-homes". Open beta, so confirm how push events are delivered first |
| Basin (Pipelines, Iceberg tables in R2, SQL) | **Later** | When we want cross-org questions (pastes per org, time per question across all assessments) that the Postgres `summary` can't answer cheaply. The finalize Workflow would send one row per recording plus markers. Data lands in minutes, not real time. GA. Not for the player |
| Workers AI / AI Gateway | **Later** | An AI summary analyzer as a Workflow step, called through AI Gateway (free core features, retries, logs) |
| Cache API | **Later** | Edge cache for immutable segments, keyed by R2 key, after the auth check. Only helps latency: R2 reads cost $0.36 per million and egress is free. Per data center and doesn't work on previews |
| R2 Infrequent Access | **Later** | Recordings older than 30 days, through a lifecycle rule. 30-day minimum, plus a retrieval fee |
| Workers Analytics Engine | **Later** | Ops dashboards (bytes per recording, `incomplete` rate). Sampled and kept 3 months, so it isn't the record of anything |
| Flagship | **Skip for now** | Capture on or off per org is a column on the org row; that's simpler and takes effect immediately. Consider Flagship if we want a kill switch or a percentage rollout |
| K2 Streams | **No** | Durable logs, but 20 streams per account, no reading from an offset or time, and at most 30 days of retention. Recordings need a log per session, read by key, kept for months |
| DO point-in-time recovery | **No** (as a recording backup) | 30 days, restores the whole object only |
| Queues | **No new queue** | Workflows cover finalize. The only queue use is the Artifacts push subscription, which Queues delivers |

## Long-term scaling

### Volume and cost

Assumptions: an interview hour is about 400 KB raw and about 150 KB after gzip, plus small snapshots. Budget 0.5 MB per interview and 50 KB per assessment.

Cloudflare list prices at the time of writing (check before relying on them): R2 storage $0.015/GB-month, R2 class A writes $4.50 per million, no egress fees. DO SQLite: rows written $1.00 per million after 50M included, storage $0.20/GB-month after 5 GB included.

| Sessions per month (interviews + assessments) | New R2 data per month | Total R2 at 12-month retention | R2 cost | DO rows written | Postgres batch inserts |
| --- | --- | --- | --- | --- | --- |
| 1k (about where we are) | ~0.3 GB | ~4 GB | ~$0 (free tier) | ~3M | ~0.6M |
| 10k | ~3 GB | ~35 GB | ~$0.50 | ~30M (included) | ~6M |
| 100k | ~30 GB | ~350 GB | ~$5 | ~300M (~$250) | ~60M (too many) |

DO rows written assume ~1,500 batches per interview hour, each written once and deleted once (deletes are billed as writes too, as is every index row and every `setAlarm`). Hence no secondary index on `rec_pending`.

Storage is never the problem. The two things that grow are **DO rows written** and **Postgres batch inserts**. Take-homes as planned are small (commits and a note). They only get big if we add local capture or agent transcripts, and then the index and per-stream segments keep the player from loading everything.

### Levers, in the order we'd use them

1. **Batch longer.** 1s to 3s cuts DO writes about 3x with no loss of timing, since each row holds individually timestamped records.
2. **Move remote producers to a DO `PendingStore`** once Postgres batch inserts pass about 20M a month, or about 5% of database write time. One DO per recording, same writer code. Only the port implementation changes.
3. **Fewer snapshots for large states.** A snapshot every N segments plus diff-only segments, as a new format version. Readers keep the old one.
4. **Retention per plan.** For example, 30 days on Free, 12 months on paid plans, custom on Enterprise. Also a billing lever.
5. **R2 Infrequent Access** for recordings older than 30 days, through a lifecycle rule.

### Things that must hold at any scale

- **List views never touch R2.** They read `recordings` and `summary`.
- **Finalization runs off the live path.** Producers only flush. Verification, analyzers and indexes run in the finalize Workflow.
- **Bounded storage per DO.** Pending rows are cleared at every rollover, so a 6-hour session costs the same per minute as a 30-minute one.
- **Bounded player work.** A seek costs one snapshot plus at most 5 minutes of records per visible stream.
- **Old recordings stay readable.** Every version of the format, kinds and analyzers is kept in the reader. If Yjs 14 changes its encoding, `yjs-doc@1` keeps its decoder and new recordings use `yjs-doc@2`.

## Monitoring

Plain Sentry errors with fingerprints, reaching the existing Slack alert. No cron or uptime monitors.

- A segment write to R2 fails after retries.
- A recording finalizes as `incomplete`, tagged with the kind and reason. A rise points to a producer bug.
- A recording is stuck in `finalizing` for over an hour (the daily job reports it).
- The ingest endpoint rejects a batch (bad token, kind mismatch, decode failure).
- The production canary checks its room and assessment each have a `ready` recording that replays to the saved state.

## Rollout

Phases, scope, exit criteria and rollback for each step are in [2026-12-session-replay-phases.md](./2026-12-session-replay-phases.md).

Phase 0 costs about a day more than a recorder built only for interviews. That day buys every row of "What a pivot would cost".

## Testing

Contract suites in `packages/recording`, run against every implementation:

- **Every `StreamKind`**: random records, then write, read, and check `stateAt(t)` equals the state built directly, at every record and around segment boundaries. Snapshot and record encodings round-trip. `finalHash` is stable.
- **Every `PendingStore`**: append, list and delete are idempotent on `(stream, writerId, seq)`, and gaps are reported.
- **Every `SegmentSink`/`SegmentSource`**: writing the same `seq` twice is harmless, and a missing segment is reported, not thrown.
- **Writer**: a crash between the R2 write and the pending delete, and between rollover and finalize.
- **Reader**: unknown kinds, record types and format versions are skipped and reported.

Product tests: the room producer with several clients and AI streaming, and the browser recorder (typing, paste, undo, reset, language switch, two tabs, a lost batch giving `incomplete`). Before enabling for everyone, run a one-hour session on staging and compare DO writes and R2 bytes with the table above.

## Open questions

1. **Plan gating.** Every plan advertises playback. Keep it everywhere, or limit retention on Free?
2. **Default retention.** 12 months is a guess. Ask the teams what their policies require.
3. **Integrity wording.** Facts only ("pasted 840 characters at 12:31"), never "suspicious". Confirm that's the line.
4. **Candidate timeline.** Is one view per candidate across assessment, take-home and interview something teams want? The links table allows it either way.
5. **Take-homes.** Do the teams give them today, do they allow agents, and do they already do a walkthrough call afterwards?
6. **Interviewer notes and whiteboard in playback.** Both fit as extra streams or linked recordings. Wait for someone to ask.
