# Native SQLite Chat Architecture

### EPUB Memory Book corrections

Ranges are zero-based and inclusive. After explicit confirmation, the server takes the lorebook management transaction and then the selected chat's save lock. It verifies the ordinary book snapshot, attachment, chat revision and ordered SQLite message UUIDs before saving all corrections together. The book stores both logical positions and UUIDs. Missing or ambiguous anchors, stale snapshots and remaining overlaps block the save. The chat is unchanged.

Google AI Studio retries run inside the generation's existing owner and slot. Streaming jobs record retry counters in their existing event sequence. For non-streaming jobs the generation-job migration adds a nullable `google_retry_json` column. The owner atomically updates the attempt and limit on the running job, and authenticated result polling on any worker can read them. Older jobs have no retry progress. Reconnecting reads the same job and never issues a provider request.

STMB connection snapshots contain preset cache mode/lifetime in `providerOptions` and connection-owned Google service tier/API mode in `requestOverrides`. Older queued snapshots retain their captured Google options in `providerOptions`; absent options resolve to caching off, a five-minute lifetime, no explicit Gemini tier, and `latest` Google mode. The profile's `skipCaching` defaults to true when absent, including in older queued jobs; an explicit false preserves the selected connection's cache mode. No database migration or job rewrite is needed.

Connection Profiles store `gemini_service_tier` and `google_api_mode` in their existing `request-overrides` object. On connection-manager initialization, missing fields are copied once from the profile's named completion preset; a selected profile without a named preset uses current connection settings, and other missing values use the defaults above. Explicit profile values, including an empty service tier, take precedence. Later sampler preset changes do not modify these fields, and preset saves/exports omit them. Create/Update captures them from the API connection panel; normal profile activation and background snapshots both use the profile values. Migration uses the existing settings save path and server locking, without new files, locks, or chat identity changes.

OpenAI connection profiles store `openai_cache_mode` in `request-overrides`. Missing settings disable caching. Only `on` opts into provider defaults. On GPT-5.6 and later, `off` skips prompt cache reads and writes. No migration or queued job rewrite is required.

Google AI Studio connection profiles also store `gemini_cache_write_mode` in `request-overrides`. Profile activation and background requests, including STMB, use the saved value. Missing settings and the old `default` value disable new writes. Only `on` opts into Google defaults. Claude presets and snapshots treat legacy `inherit` as off. Explicit `server` and `automatic` selections enable the corresponding policy. STMB skip-caching overrides all three provider settings. The opt-out is sent per Gemini 4 request and is excluded from the Google continuation fingerprint. This field needs no database migration or queued-job rewrite.

This document records Aikobots’ native SQLite storage decisions, the current transitional mutation model, and the target mutation contract.

`AGENTS.md` is the governing project directive. This file must not be treated as proof that every current mutation path already satisfies the target architecture. Claims in this document must remain consistent with verified code and tests.

## Gemini background generation and recovery

Direct Google AI Studio detached jobs that qualify for stored stateful text conversations request background execution automatically. The selected tier, including Flex, stays on the request. An explicit background rejection permits one foreground attempt. A definitive Interactions incompatibility permits legacy generation. Neither a lost acknowledgement nor a 499 permits replaying the prompt. Recovery requires the exact interaction ID. Without one, no worker can reliably look up or cancel the remote work.

The immediate migration of `DATA_ROOT/_generation-jobs/jobs.sqlite` adds nullable `google_mode` and `google_job` columns and a partial active-job index. Existing jobs retain their original behavior. Mode records pending, foreground, background or legacy dispatch. Private JSON holds the remote ID, parser checkpoint, opaque upstream cursor, model, API version, tier, ownership epoch, cancellation dispatch marker, manual check lease, safe assembly response metadata and a secret reference with a job-specific credential HMAC. The original key is read from the owner's secret store and must match. No API key, prompt, raw provider response or secure entry is stored. Public job status exposes mode, status, slot occupancy, check and release eligibility, and the release threshold alongside the existing local job fields.

For input ending in assistant text, the private `google_job.prefill` checkpoint records the trailing assistant step count, whether a user step precedes it, and a job-specific HMAC of the text. It commits with the accepted interaction ID. Any worker can then verify and skip echoed assistant input before reconciling a Continue reply. Terminal checkpoints drop this metadata. Older jobs keep their previous behavior and need no migration.

Each translated event, local sequence, parser checkpoint and Google cursor commit together under one immediate SQLite transaction. Final blocks or JSON result commit with terminal state. Recovery checks the exact durable output prefix including thought and signature boundaries before appending a missing suffix. An ambiguous match preserves the existing output. The job UUID and hashed owner identify the admitted request and its immutable recovery target. The chat save path still validates message and swipe identities. The separate continuation database accepts completed interactions only.

Every 15 seconds workers check for abandoned jobs. After three missed heartbeats or an explicit shutdown handoff, one worker claims the original slot and increments the epoch under the write lock. Obsolete owners cannot publish, refresh the lease or finalize. The replacement retrieves the stored interaction and resumes a background stream where safe. A foreground fallback may allow lookup of stored output but cannot guarantee continued execution. Paused, incomplete or failed interactions never trigger automatic tools, continuation or another paid prompt. Use Continue explicitly after saving partial text.

When a non-streaming Google interaction fails with nonblank answer text, the terminal checkpoint stores the translated answer in `result_json.choices[0].message.content` alongside the generic error before releasing the interaction ID. The job stays failed and its authenticated result returns HTTP 502. Recovery metadata exposes only a `hasPartialReply` flag for this output. The client saves the unfinished reply through the usual validated chat mutation, or offers placement if the target changed. Closing the tab or saving a later reply does not discard this output. Failed-job retention still applies. No migration is required. Earlier failures that lost their text and interaction ID cannot be recovered.

When a managed Google stream ends with status `failed` and the validated model output contains nonblank answer text, the same transaction commits the final events and `google_job.hasPartialReply: true`. Recovery metadata exposes the same flag as for non-streaming replies. The client replays the text from `generation_events` without storing a second copy in `result_json`. Thoughts and whitespace alone do not qualify. No migration is required. Streams finalized before this change keep their previous recovery behavior.

When Google pauses for `requires_action`, the checkpoint retains translated answer text. Later checks accept identical text or an exact extension. A conflicting or shortened answer leaves the original intact and the job paused with `mismatch`. A failure that omits output can use the saved answer. Failed partial replies remain available for 24 hours from failure.

Background submission, status retrieval, stream resumption and legacy fallback share the configured Google 503 retry budget. The private job checkpoint stores the limit and consumed attempts across worker takeover. When a managed job completes, fails or is cancelled, `google_job` retains mode, status, any `googleRetry` counters (`attempt` and `limit`) and the streamed partial reply flag when applicable. On legacy fallback, the same immediate transaction clears the managed checkpoint and transfers non-streaming retry progress to `google_retry_json`. Streaming jobs retain their existing progress events. Once Google returns an interaction ID, recovery uses only that ID. Successful in-progress status checks continue polling without consuming retries. Other lookup failures and exhausted retries pause recovery. Stop interrupts retry waits. Cancellation sends one request per cancellation attempt and stops automatic verification on errors.

Managed jobs hold their original slot and outstanding allowance through recovery, including paused jobs. Older deferred jobs stay paused and count as general slots if the original allocation is missing. Existing jobs may exceed capacity until enough finish or are released. Active checkpoints have no age cutoff. The separate continuation cache retains its 23-hour lifetime. Authenticated unresolved recovery records can outlive the browser's seven-day local storage limit.

Streaming creation allows 15 minutes for headers. Initial and resumed streams allow 15 minutes between received bytes. Non-streaming creation allows 30 minutes through body consumption. Resumed headers and individual status GETs each allow 30 seconds. Healthy checks repeat after three seconds. A lost submission acknowledgement or stale owner without an ID becomes `submission_unconfirmed`. A failed lookup, missing credential, ambiguous output or `requires_action` pauses the job. The authenticated `POST /api/backends/chat-completions/generations/:id/check` performs one bounded lookup for a paused job with an ID.

Only user Stop or Cancel authorizes remote cancellation. The immediate transaction records Stop and fences any concurrent manual check. A worker commits the dispatch marker before one cancellation POST with a 10-second limit. Takeover verifies status using the same ID and durable Stop timestamp. A late creation acknowledgement can still supply that ID. Verification continues every three seconds while Google reports ongoing work. Errors pause verification. Confirmed cancellation or another terminal status frees the slot and prevents reply application.

Shutdown before cancellation dispatch hands the durable Stop to the next worker. If the original credential is unavailable, a later Stop can reclaim a paused interaction with an ID and no dispatch marker. The transaction preserves the original Stop timestamp. Once the dispatch marker is committed, takeover only verifies the outcome. A definitive creation rejection or a validated terminal interaction settles Stop without publishing output. Managed streams report `generation_cancelled` so the receiving tab restores the saved chat.

My Generation Jobs lists failed managed jobs only while they have an unresolved recovery record. It offers explicit release for paused managed work or 25 seconds after durable Stop, including during creation. The authenticated `release` intent on the existing cancellation endpoint rechecks ownership and eligibility atomically, removes the private checkpoint and records `locally_released`. Google may still generate and bill. A lost release response triggers a status read. Discard of a terminal reply only resolves local recovery.

### PM2 shutdown

Set `kill_timeout: 30000` in the production PM2 app declaration (or `--kill-timeout 30000`). The deployment configuration is external to this repository. On SIGINT or SIGTERM workers stop accepting ownership, release checkpointed background jobs and wait for outstanding work, including pending IDs and foreground requests. PM2 can still terminate the process at its configured timeout. A hard kill before the first ID commit can still prevent provider recovery. Deploy the ownership-aware code to all workers before enabling traffic to the new recovery paths. Older workers cannot enforce the new leases.

## Optional Google stateful conversations

Google API mode `stateful` opts into provider-held conversation history, including secure lorebook prompts. The default remains stateless. This uses the existing settings and connection-profile persistence. Google retains stored interactions under its own retention policy; disabling this mode or rebuilding context does not delete previous provider records.

Continuation metadata lives in `DATA_ROOT/_google-interactions/state.sqlite`, independently of chat databases. Records contain only an opaque interaction ID, credential-keyed HMACs of the exact input/output steps and scope, and an expiry. Prompt text, lorebook text and credentials are never stored in this database or returned to clients. Scope includes the authenticated user, chat scope, endpoint, model and context configuration. Sampling parameters, thinking levels and service tier are resent on every turn without invalidating history. Explicit token budgets that require GenerateContent use stateless generation.

SQLite WAL, a 10-second busy timeout and immediate write transactions coordinate all PM2 workers. Connections close after each operation; there is no process-local continuation cache. Records expire after 23 hours and expired rows are removed on successful writes. Concurrent completions may replace an optimization record, but exact prefix matching prevents using the wrong answer. This adds no chat migration and never mutates messages, swipes or identities.

Only completed text interactions with an exact matching history prefix are continued. Edits, changed swipes, context trimming, changed lorebook content or provider configuration cause a fresh full-prompt interaction. Tool/multimodal requests and requests without chat scope remain stateless. Missing/expired provider IDs retry once with the full prompt; authentication and ambiguous failures do not retry. Metadata failures fall back to full-prompt generation. Only generated output is forwarded to clients; stored interaction resources are never exposed.

## Additional connection parameters

Chat-completion settings and saved completion presets also support an `additional_parameters` map keyed by provider source. Each entry holds the three existing YAML strings (`custom_include_body`, `custom_exclude_body`, `custom_include_headers`); custom connections continue using the legacy top-level fields. Connection profiles store only their provider's entry in `request-overrides` (legacy custom profiles retain top-level fields). Missing provider entries resolve to empty strings, and legacy custom fields are ignored for other providers. Presets containing the map restore it; older presets without it preserve current connection settings. These additions use existing settings/preset persistence and locks, require no chat migration.

Applying a connection profile without stored parameters for its provider preserves the current values; explicitly saved empty values clear them.

## Architectural Status

Aikobots has completed the storage-engine transition from `sql.js` whole-file persistence to native SQLite through `better-sqlite3`.

Ordinary reads and writes now operate directly against SQLite:

1. Resolve and validate the target chat path.
2. Acquire any required application-level coordination.
3. Open the target `.sqlite` file.
4. Execute bounded reads or one transaction containing the complete requested mutation.
5. Commit through SQLite.
6. Close the connection.
7. Release application-level coordination.

Ordinary saves must not load the entire database image, call `db.export()`, or replace the complete `.sqlite` file. Full serialization is reserved for explicit raw SQLite export.

The mutation architecture is not yet considered fully resolved.

Some existing routes may still retain legacy client-authoritative behavior, including:

- full-chat saves;
- loaded-range saves;
- reconciliation based on submitted positions;
- swipe operations based on mutable array indexes;
- compatibility helpers that replace broad portions of chat state;
- destructive helpers whose call sites require audit;
- revision checks performed outside the mutation transaction.

These paths are transitional unless they are explicitly restricted to creation, import, restore, migration, administrative repair, or intentional clear-all behavior.

The target state is one authoritative explicit-mutation model based on stable identities, server-controlled revisions, one transaction per semantic operation, idempotent retries, and defined conflict behavior.

## Project Priorities

Storage work must prioritize:

1. Preventing exposure of secure lorebook content through storage, logs, diagnostics, errors, or tests.
2. Preventing accidental loss, duplication, replacement, or corruption of existing chats and messages.
3. Preserving edits and new-message creation.
4. Improving long-chat reliability and speed through bounded reads and incremental mutations.
5. Keeping changes targeted and reviewable without preserving an incorrect architecture merely to minimize code changes.

## Resolved Native SQLite Decisions

- Driver: `better-sqlite3` 12.x.
- Runtime floor: Node.js 20.
- Connection lifetime: short-lived, normally one connection per storage operation.
- Journal mode: WAL.
- Durability: `synchronous = FULL`.
- SQLite lock wait: `busy_timeout = 10000`.
- Automatic WAL checkpoint threshold: 1,000 pages.
- Foreign keys enabled.
- Existing `.sqlite` files are upgraded in place.
- Existing `.jsonl` chats remain supported as migration or import inputs.
- Ordinary reads are bounded SQL reads.
- Ordinary writes use native transactions.
- Ordinary saves do not serialize or replace the complete database file.

Short-lived connections are intentional. Aikobots may have many chat databases, and files can be renamed or deleted. A global connection cache would retain file handles and complicate safe rename, delete, export, and WAL-sidecar handling.

Every native connection applies:

```sql
PRAGMA busy_timeout = 10000;
PRAGMA synchronous = FULL;
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA wal_autocheckpoint = 1000;
```

These settings must be verified under the production deployment model. They do not replace correct transaction boundaries, revision handling, or mutation semantics.

Production uses multiple PM2 workers sharing one local `DATA_ROOT`. The filesystem must support SQLite byte-range locking and shared-memory behavior correctly. Network filesystems must not be assumed safe for WAL without explicit validation.

STMB memory reminders store only per-chat delivery checkpoints in `chat_metadata.STMemoryBooks.memoryReminderState`. The existing revision-checked metadata save path persists them; no message or lorebook content is copied into reminder state. The browser keeps the visible toast locally, while the saved checkpoint prevents a repeat after reload. Reminder counts use logical chat positions, including messages outside the loaded window.

## Key Files

- `src/sqlite-manager.js`: native connection configuration, schema upgrades, JSONL migration, bounded reads, UUID lookup, transactions, and raw export.
- `src/chat-storage.js`: canonical companion paths, cross-process locks, lifecycle cleanup, and storage snapshots.
- `src/endpoints/chats.js`: path validation, authorization, revisions, active sessions, mutations, compatibility routes, imports, restores, repairs, and exports.
- `src/chat-paths.js`: canonical `.sqlite`, `.jsonl`, `.sqlite-wal`, `.sqlite-shm`, and lock paths.
- `migrate-sqlite.js`: one-shot migration and integrity validation.
- Storage and endpoint tests: engine, mutation, migration, and multi-worker regression coverage.

Any other route, extension integration, background task, or helper capable of mutating chat storage is part of this architecture and must satisfy the same invariants.

## Current Storage Schema

The current documented storage version is:

```text
20260711
```

The current base schema is:

```sql
CREATE TABLE metadata (
    key TEXT PRIMARY KEY,
    value TEXT
);

CREATE TABLE messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_index REAL,
    content TEXT,
    message_uuid TEXT
);

CREATE INDEX idx_messages_order_index
    ON messages(order_index);

CREATE INDEX idx_messages_message_uuid
    ON messages(message_uuid);
```

The first ordered row is the chat header. Logical messages follow it.

`messages.content` remains the compatibility JSON representation of the complete record, including embedded swipe data.

`messages.message_uuid` mirrors the durable message UUID stored in the JSON object and permits indexed lookup.

This schema describes the current baseline. It does not yet enforce every target identity constraint.

### Recent-chat activity

SQLite chat metadata may contain `last_activity_at`, an epoch-millisecond timestamp used only to compile and order the welcome screen's Recent Chats list. It records the most recent successful committed change to the canonical message sequence or state.

Qualifying changes are message append, insert, edit, reorder, delete, truncate, clone, persisted swipe creation/edit/deletion/selection, and message visibility changes. Imports use import time. A copied, duplicated, or branched target uses its creation time without changing the source. A newly created empty chat receives no activity timestamp until its first message is persisted.

An ordinary new direct character chat remains client-only while it is empty or contains only an untouched local greeting. A nonempty temporary chat is persisted after it contains a user message, a message edit taints it, or it accepts a foreground normal, continue, regenerate, or generated-swipe request. Failed accepted requests persist the restored nonempty opening; a request that began with zero messages does not manufacture storage unless it produces a message. Quiet generations, dry runs, impersonation, rejected requests, and detached recovery resumes do not independently dirty a pristine opening. Explicitly confirming Recommended Chat Setup may persist a pristine greeting so its selected resources can be bound atomically, but it cannot create zero-message chat storage. A chunked hydration response carries the opaque active-chat key captured when its request began; direct-character loads first expand a shallow character and verify that its selected owner did not change before capturing that key, so resolving a missing chat name cannot invalidate the load's own response. If that key is no longer active, the client rejects the response without treating it as proof that the current chat is new or changing the current chat's temporary/revision state. Only an accepted missing-chat response initializes a temporary chat at revision zero. Immediately before the first user message is appended to an existing empty SQLite chat, the client appends the selected greeting through the revision-checked SQLite message mutation; later messages then use the normal tail-checked append path. The client retains the server-reported SQLite storage mode while this local greeting is displayed and does not fall back to an ordinary full-chat replacement. An explicit Send owns a stable message UUID and leaves its text and pending attachments in the composer until that message is acknowledged; background generation, continue, regenerate, swipe, impersonation, and tool recursion do not consume the composer. If persistence rejects an optimistically rendered send, the browser rolls back the unsaved message and restores its draft without overwriting newer input. A SQLite append whose message UUID and sanitized payload already match an existing row is acknowledged as an idempotent no-op, even if its original tail or base revision is stale; reusing that UUID for different content remains a conflict.

Chat rename, chat-header metadata, persona or participant-history synchronization, group membership/configuration, opening a chat, pin changes, export, backup, migration, repair, compaction, and other maintenance do not update this value. Failed, rolled-back, no-op, and idempotently replayed mutations do not update it.

### Ordinary swipe text edits

An ordinary swipe text edit is addressed by the message UUID and the client-captured selected swipe UUID. While the compatibility request still carries the complete message record, the server rejects selected-swipe replacement, swipe reordering, and changes to persisted sibling swipe text or metadata. Sibling comparisons use the canonical persistence form so runtime-only fields that storage intentionally removes do not create false conflicts.

### Interrupted overswipe repair

Generating a new swipe past the right edge uses an in-memory pending target that is separate from the canonical message `swipe_id`. The client allocates the new swipe's UUID when it captures that target, then materializes the `swipes` and `swipe_info` slot with that exact UUID before changing the canonical index. Later streaming and save steps require the same UUID to still own the slot and reject the generation if either the slot identity or selected swipe changed. Saves therefore cannot persist a one-past-the-end generation sentinel or apply generated content to a different swipe that occupied the same array index.

Modern SQLite chats receive a one-time `swipe_state_scan_version` maintenance scan on load. The scan repairs only the exact legacy overswipe shape where `swipe_id === swipes.length`, the swipe list is non-empty, and selecting the final materialized swipe makes the entire message pass active-swipe validation. Other out-of-bounds or contradictory states are left unchanged for explicit diagnosis. A successful repair preserves the chat revision and activity timestamp and requires the client to reload the repaired chat before writing.

Chat-header metadata changes use a dedicated revision-checked SQLite mutation for direct and group chats. The mutation replaces the sanitized `chat_metadata` object atomically, records an operation receipt, and does not read, validate, or rewrite message rows. This allows metadata such as chat-bound lorebooks to persist for empty chats and independently of message-range state.

Direct and group SQLite chats also expose a dedicated revision-checked message insertion mutation. The client supplies the new message and its absolute logical position. Under the existing chat-save lock, the server rejects out-of-range positions and reused UUIDs, then atomically inserts the row, repairs positional metadata in the shifted suffix, advances the chat revision and activity time, and records the operation receipt. Slash commands that use `at=` call this mutation instead of submitting a loaded-range replacement.

Pinned and unpinned chats form separate display tiers; each tier sorts by `last_activity_at` descending. Legacy chats without the metadata value use their last persisted message timestamp without writing a migration value or consulting filesystem modification time. Chats with neither value are omitted until qualifying activity occurs.

## Message Identity

Every logical message has two conceptually different identifiers:

```text
db_message_id
message_uuid
```

In the current schema:

```text
db_message_id = messages.id
```

`db_message_id` is internal database identity.

`message_uuid` is the durable identity used by clients and mutation APIs.

A message must not be externally identified primarily by:

- `order_index`;
- array position;
- DOM `mesid`;
- loaded-range position;
- message content;
- timestamp;
- database row ID alone.

The client must create `message_uuid` before the first persistence request involving a new message. Rerendering, hydration, retry, move, or reordering must not create a new UUID for the same logical message.

The indexed database column is the authoritative mutation target. The UUID inside `content` is a compatibility mirror. Manager-owned writes must keep them synchronized. A mismatch is an invalid state that must be detected rather than silently resolved.

The final schema must enforce UUID uniqueness within the intended scope after existing data is audited and repaired. A likely staged form is a partial unique index excluding the header or other legitimate null values:

```sql
CREATE UNIQUE INDEX ... ON messages(message_uuid)
WHERE message_uuid IS NOT NULL;
```

Do not add this constraint blindly if existing chats contain duplicate, malformed, or missing identities.

## Swipe Identity

Storing all swipes inside one message row makes a row update atomic, but it does not by itself provide stable swipe identity. A transaction can still atomically edit or select the wrong swipe if the target is only a mutable array index.

Independent swipe operations require durable `swipe_uuid` values where the client can:

- create a swipe;
- select a swipe;
- edit a swipe;
- delete a swipe;
- reorder swipes;
- retry swipe creation;
- regenerate while preserving history.

The client must create a swipe UUID before persistence when later operations may refer to that swipe.

Runtime replacements of embedded swipe metadata, including per-token streaming updates, must preserve the slot's existing valid swipe UUID. A legacy slot without a valid UUID may receive one during replacement, but replacing timestamps or `extra` metadata must not change an established identity.

Use the smallest safe representation.

### Embedded swipe UUIDs

Keep swipes embedded in `messages.content` if that representation can safely support:

- one durable UUID per swipe;
- UUID-based selection, edit, delete, and reordering;
- preservation of swipe metadata;
- conflict detection;
- idempotent retries;
- deterministic migration.

### Normalized swipe table

Introduce a swipe table only if embedded swipe data cannot establish those invariants without broad ambiguous replacement.

Possible conceptual fields include:

```text
messages:
- db_message_id
- message_uuid
- order_index
- current_swipe_uuid
- row_version
- created_at
- updated_at
- last_updated_device_id

swipes:
- db_swipe_id
- db_message_id
- swipe_uuid
- swipe_index
- content
- metadata
- row_version
- created_at
- updated_at
- last_updated_device_id
```

Normalization must be justified by actual supported operations, not theoretical preference.

## Ordering

`order_index` remains ordering data and may remain `REAL`.

It must not serve as durable message identity.

Moving, inserting, deleting, cloning, or reindexing messages must preserve unaffected message and swipe UUIDs.

Fractional insertion may use the midpoint between adjacent order values. If precision no longer permits a distinct midpoint, reindexing must occur atomically and change only ordering information unless another change is explicitly required.

Helpers using physical row order must account for the header without exposing the header offset as logical identity.

## Read Flow

Normal reads use bounded SQL operations, including:

- reading the header;
- reading the revision;
- counting logical messages;
- reading the tail;
- reading a range;
- locating a message by UUID;
- reading only rows required by a mutation.

A logical response composed from multiple queries must use a read transaction when needed so it cannot combine values from different committed revisions.

The browser may continue to receive complete swipe data for each returned message. Chunking remains by logical message unless measured evidence justifies a separate swipe-loading design.

Active chat saves use the revision acknowledgement queue. The client adopts the confirmed revision before the next save. Retries use the original operation ID and base revision. All direct and group reads, including unchunked requests, require SQLite for stored histories. A JSONL-only history returns HTTP 409 with `chat_migration_required` for normal access. The same name remains reserved for creation and imports. An old reference ending in `.jsonl` resolves to its SQLite counterpart when present.

Swipe displays and picker eligibility do not create swipe data. An ordinary text edit of a stored message without swipes preserves the absence of swipe fields. A real swipe operation can initialize the structure through the existing mutation path.

JSONL content is read only for explicit conversion, import and recovery backups. JSONL export reads SQLite.

## Target Mutation Contract

Existing-chat changes must become explicit semantic operations, for example:

```text
create message
append message
insert message
edit message UUID X
delete message UUID X
truncate after message UUID X
truncate all messages
add swipe UUID Y to message UUID X
select swipe UUID Y on message UUID X
edit swipe UUID Y
delete swipe UUID Y
reorder swipes
move message UUID X before UUID Y
copy message UUID X
rename chat
duplicate chat
import chat
restore chat
migrate chat
```

A routine mutation request should contain only:

- the intended operation;
- stable target identity;
- changed data;
- `base_revision`;
- `operation_uuid`;
- `device_id`;
- operation-specific preconditions.

The client must not resend a complete chat or broad loaded range merely to identify one changed entity.

## Server-Authoritative Revision

Every existing chat must have an integer revision.

Every ordinary mutation request must include:

```text
base_revision
```

The mutation must:

1. Begin the write transaction.
2. Read the persisted revision inside the transaction.
3. Compare it with `base_revision`.
4. Reject the operation if stale.
5. Perform the complete semantic mutation.
6. Increment the chat revision exactly once.
7. Record the resulting revision.
8. Record the successful operation UUID.
9. Commit.

Revision validation, mutation, revision increment, and operation recording must share one transaction.

Do not:

- validate revision only before the transaction;
- increment revision before all mutation work succeeds;
- update data and revision in separate transactions;
- use client timestamps as authoritative conflict order;
- silently apply last-write-wins behavior.

## One Semantic Operation, One Transaction

One user-visible action must commit atomically.

Examples include:

- editing or deleting a message;
- truncating after a message;
- adding and selecting a swipe;
- deleting a selected swipe and choosing the new selection;
- regenerating a response;
- moving or copying a message;
- importing or restoring a chat;
- renaming a chat when multiple records or files are affected.

If any required statement fails, the entire semantic operation must roll back.

A transaction does not make a logically incorrect replacement safe. Routine mutations must not be implemented by transactionally deleting and rebuilding the complete chat.

## Idempotent Retries

Every logical mutation attempt must include:

```text
operation_id
```

The client reuses the same operation UUID when retrying the same logical request.

Inside the transaction, the server must:

1. Check whether the operation UUID already committed.
2. If so, verify the replay matches the original operation.
3. Return the recorded result or another safe idempotent response.
4. Otherwise perform the mutation.
5. Record the operation type, target, resulting revision, and safe response data.
6. Commit.

The operation must not be recorded as successful before the mutation commits.

Reusing one operation UUID with a materially different payload must be rejected.

The operation log must have a bounded retention policy sufficient for realistic retry and reconnect windows.

SQLite chats persist the newest 4096 operation receipts in `operation_receipts`. Each receipt contains only a request fingerprint and safe acknowledgement data; chat or secure lore content is not copied into the receipt. Receipt insertion occurs in the same transaction as the chat mutation.

## Device Identity and Time

Clients may provide a random installation-scoped:

```text
device_id
```

This must not be hardware fingerprinting.

A successful mutation may record:

```text
last_updated_device_id
```

Device identity is diagnostic. It does not decide whose write wins.

Server-generated timestamps are authoritative for storage events such as:

```text
created_at
updated_at
committed_at
```

Existing client timestamps may be preserved separately when they represent composition, generation, or imported history.

Client clocks must not determine ordering or conflict resolution.

The design must remain correct when:

- a device clock is wrong;
- a clock moves backward or forward;
- a suspended device submits an old request;
- requests arrive out of creation order;
- two devices begin from the same revision.

## Conflicts and API Responses

A stale revision must return an explicit conflict response containing safe metadata such as:

- submitted base revision;
- current server revision;
- operation type;
- confirmation that the operation was not applied;
- whether the client must reload or reconcile.

A successful mutation response must provide enough authoritative state for the client to update without reconstructing the result from assumptions. Depending on the operation, this may include:

- operation UUID;
- resulting revision;
- changed message UUID;
- changed swipe UUID;
- normalized changed entity;
- authoritative selected swipe UUID;
- ordering information;
- deleted UUIDs;
- server timestamps;
- idempotent replay status.

Success must not be returned before commit.

## Transitional Compatibility Paths

The current code may still contain:

- full-chat saves;
- loaded-range saves;
- compatibility save helpers;
- UUID-targeted mutations;
- append and truncate helpers;
- clone or move behavior;
- group-chat variants;
- repair and migration routes.

Every path must be inventoried and classified as:

- temporarily required by an active caller;
- required only for creation, import, restore, migration, or repair;
- unused;
- immediately replaceable;
- unsafe and requiring disablement.

Full-chat, loaded-range, and explicit CRUD must not remain equally authoritative mutation systems.

The target is one explicit mutation model plus narrowly isolated replacement operations.

## Full Replacement and Destructive Helpers

A helper that deletes or replaces all logical messages is not inherently wrong. Its call sites determine whether it is safe.

Full replacement may be valid for:

- new chat creation;
- import;
- restore;
- migration;
- administrator repair;
- explicit clear-all;
- explicit truncate-all.

`/api/chats/save-prefix` is creation-only. It rejects an existing target and a
source/target path collision; it is not an implicit restore or replacement path.

Migration retires a source only after SQLite integrity and ordered record comparison succeed. The allowed differences are removal of split bookkeeping, construction of a missing group header and assignment of missing message and swipe UUIDs. Existing identifiers and all other data must match.

It must not implement ordinary:

- edit;
- swipe selection or editing;
- regeneration;
- single-message deletion;
- truncation after one message;
- stale-client reconciliation;
- autosave;
- routine persistence.

An empty array, missing UUID, omitted range, absent unloaded message, or partially hydrated payload must never silently mean “delete everything.”

### Truncate after UUID

This operation must:

- validate the target UUID;
- preserve the target when that is the defined behavior;
- delete only later messages and dependent data;
- preserve earlier UUIDs;
- update ordering only where necessary;
- increment revision atomically;
- return authoritative deleted identities.

### Truncate all

This operation must:

- require explicit destructive intent such as `truncate_all: true`;
- never infer intent from a missing UUID;
- preserve required header and metadata;
- delete all logical messages and dependent data atomically;
- increment revision atomically;
- return authoritative empty-chat state.

These are separate semantic operations and must not be overloaded ambiguously.

## Loaded-Range and Full-Chat Compatibility

While a compatibility path remains, it must:

- require `base_revision`;
- require active-session validation where applicable;
- reject sparse or ambiguous ranges;
- reject ranges beyond the server tail unless append is explicit;
- verify submitted UUIDs against the authoritative range;
- reject partially hydrated full replacement;
- never infer deletion from unloaded messages;
- preserve unseen authoritative state;
- log safe operation metadata for migration tracking;
- identify its active caller and removal criteria.

Compatibility tests may prove that loaded-range writes preserve unseen data. They must be labeled transitional and must not imply that loaded-range save is part of the final architecture.

## Application Locks and PM2

Native SQLite supplies locking and transaction isolation.

Aikobots also uses per-chat application lock directories.

Application locks remain clearly justified for lifecycle operations involving the database and companion files, including:

- rename;
- delete;
- import replacement;
- restore;
- migration;
- raw export;
- sidecar cleanup.

The need for application locks around ordinary row mutations must be verified rather than assumed.

A mutation lock may remain justified when correctness depends on state outside the SQLite transaction, such as external active-session state or coordinated filesystem work.

Administrative session reset uses two shared `DATA_ROOT` stores rather than process memory. It rotates the epoch in the cross-worker-locked user record so every older signed login cookie is rejected, then removes that user's active-tab lease and cancels their in-flight protected operations under the active-session store lock. This changes authentication and active-tab identity only; it does not mutate chat storage.

However:

- revision validation belongs inside the transaction;
- row mutations belong inside the transaction;
- revision increment belongs inside the transaction;
- operation-idempotency recording belongs inside the transaction.

An application lock must not compensate for missing transaction boundaries.

If ordinary mutation locks remain, tests must verify:

- coordination across PM2 workers;
- timeout and stale-lock recovery;
- cleanup after worker failure;
- no route bypass;
- no conflict with SQLite busy handling;
- no serialization across unrelated chats.

A deterministic single-process bug must not be blamed on PM2. Fixing that bug does not prove multi-worker safety.

## Existing Database Upgrade

Opening an older database may:

1. Verify the `messages` table.
2. Add `message_uuid` if absent.
3. Create the lookup index.
4. Backfill lookup values from message JSON.
5. Update `metadata.storage_version`.

Upgrade steps must run inside an appropriate transaction and recheck schema state after acquiring the writer lock so concurrent workers cannot perform incompatible changes.

A resumable upgrade is not a complete recovery plan.

Every schema or identity migration must define:

- source and schema detection;
- backup policy;
- handling of duplicate, malformed, or missing identities;
- logical before-and-after validation;
- completion marking;
- failure cleanup;
- restoration procedure;
- compatibility with application rollback.

An identity-scan marker may record successful completion of a specific scan algorithm. It must be invalidated by future schema or identity changes and must not conceal interrupted or failed repair.

## Account statistics

Account Actions → Stats generates a versioned JSON report for all retained
history or an inclusive date range. The report uses selected message text.
Messages flagged as both user and system count as user messages. Individual
and group scopes count independently, and group user messages are included in
group totals without being attributed to individual characters.

Each scope counts a saved UUID, selected text, and speaker combination once.
Different saved versions count separately, and rows without identities count
individually. Copies can still add active chats or active days. Dates with an
offset are interpreted in the requested timezone. Dates stored without a
timezone retain their recorded calendar day. Undated rows are counted only
in all-time reports and are reported separately from read failures.

The shared `DATA_ROOT/_account-stats/reports.sqlite` database holds a request
and the latest successful JSON per account. Immediate transactions enforce
the one-hour cooldown for non-admins and a single leased worker across PM2.
Admins can regenerate immediately after a job finishes. All accounts are
limited to one queued or running report at a time. The worker runs
its scan in a separate process with reduced CPU priority where supported. An
abandoned lease can be reclaimed and its token cannot publish a stale result.
A failed run preserves the latest successful JSON. Account reset and deletion
remove the saved result and fence any in-flight publish.

Each SQLite chat is read through one read-only snapshot. A skipped JSONL-only history counts once toward unreadable chats, including a split history. The scan
does not hold chat save locks or upgrade storage. The report combines separate
reads across chats and settings, so it does not represent one simultaneous
account snapshot. Unreadable records are flagged. Lorebook classification
uses current account ownership and durable references, including presets.
An incomplete reference scan withholds the bound and unbound counts.

Schema 1 reports may also contain `records`. Existing reports remain valid until manually regenerated. Per-scope daily activity, message records, peak window, model families and persona pairs follow the original deduplication. Numbered chats count inherited history within the range and track lifetime endpoints separately. Persona IDs hash saved avatar filenames resolved against the account registry. Reply attribution follows the preceding identifiable user turn in individual chats. The private JSON retains up to 40 eligible user words and counts per scope in `topWords`, ordered by descending frequency with ties broken by ascending JavaScript string order. The existing `favorite` field holds the first entry or null. Reports without `topWords` keep their single-word display until regenerated. New reports exclude individual words from saved persona and character names, historical speaker names and fallback character labels, including English possessives. This does not change word totals. Vocabulary maps are discarded. No database migration is required.

### Locate unreadable statistics records

The first 20 rejected records per scan produce individual `[Account Stats] Unreadable record`
warnings in the server logs. If more were rejected, one final warning gives the
number suppressed. The report counts every rejected record. Match warnings by
account handle and job ID. The chat path is
relative to the account directory. For SQLite, `rowId` identifies
the row in `messages` and `orderIndex` gives its stored position. Diagnose
against the same snapshot when possible, since later edits can move records.
An incomplete report still completes the job and follows the same cooldown rules.

To reproduce the scan without submitting a job or saving a report, run this
from the repository with a consistent copy of the account's chat storage
(include committed SQLite WAL data). Use the matching server config and
adjust the handle and report range as needed.

```bash
node --input-type=module - /path/to/copied-data-root /path/to/config.yaml HANDLE <<'JS'
import { setConfigFilePath } from './src/util.js';
const [dataRoot, config, handle] = process.argv.slice(2);
globalThis.DATA_ROOT = dataRoot;
setConfigFilePath(config);
const { getUserDirectories } = await import('./src/users.js');
const { buildAccountStatsReport } = await import('./src/account-stats-report.js');
const report = await buildAccountStatsReport(
    { profile: { handle }, directories: getUserDirectories(handle) },
    { startDate: null, endDate: null, timeZone: 'UTC', locale: 'en' },
    { onUnreadableRecord: record => console.log(JSON.stringify(record)) },
);
console.log(JSON.stringify(report.completeness));
JS
```

## JSONL Migration

Character and group chat histories use SQLite. Manage Chats lists legacy files separately using filesystem metadata. An old link or **Convert and open** prompts for consent before switching. Cancel or a failed conversion keeps the active chat and drafts. Background work never initiates conversion.

| Files present | Runtime behavior |
| --- | --- |
| SQLite only | Read, edit and perform lifecycle operations under the existing safeguards. |
| JSONL only | Reserve the name and require explicit conversion. |
| Both | Read and edit SQLite. Block rename, deletion, replacement, force push and dependent cleanup with `chat_storage_conflict`. |
| Neither | Preserve normal missing-chat and first-save behavior. |

`POST /api/chats/migration/list` takes a character avatar or group ID. `POST /api/chats/migration/convert` also takes the logical chat name. The server checks account ownership, group membership and active-session authorization. The group metadata lock precedes chat locking. The conversion also locks its unique recovery backup against concurrent deletion.

The shared `convertLegacyChat` service streams the source and constructs a logical recovery copy with missing UUIDs filled in. It preserves the first message of headerless groups. Split conversion requires the matching head, declared counts and complete segments. Invalid records, duplicate identities, inconsistent swipes and unsafe metadata abort conversion. The backup is verified against the source and the staged SQLite database. After integrity checks and revalidation of source, lock and session, the server publishes the database with a no-overwrite hard link and retires the source. Conversion requires a writable backup directory and enabled chat backups. Migration backups use unique names and are exempt from automatic retention. Users can explicitly delete them through backup management. Restore imports a separate SQLite history.

The offline `npm run migrate:sqlite` command uses the same logical locks and verification with a temporary recovery file. Stop workers before running it. A failed conversion retains the source. If publication succeeds before a retirement failure, preserve the remaining files. Reconcile existing pairs offline only after verifying equivalence. For different histories, retain both and review them manually before resolving the conflict. Never discard a source based solely on the presence of SQLite.

## Backups and Raw Export

Normal mutations do not synchronously serialize the full chat to JSONL.

Logical backups may continue on the configured schedule and must preserve enough information to restore:

- header;
- message order;
- message UUIDs;
- swipe identities;
- selected swipe;
- relevant metadata;
- format or schema version.

Raw SQLite export is explicit and exceptional.

It must produce a consistent snapshot containing committed WAL state. Never copy only the main `.sqlite` file while committed changes may remain in `.sqlite-wal`.

Export should use SQLite-supported backup or snapshot behavior where possible and must coordinate with required lifecycle locks.

## Rename and Delete

Lifecycle operations use canonical validated paths and required locks.

Delete must account for:

- unresolved `.jsonl` and `.head.jsonl` files, which block deletion;
- `.sqlite`;
- `.sqlite-wal`;
- `.sqlite-shm`;
- lock and temporary companions where applicable.

The start-new-chat flow's optional deletion creates a non-throttled logical JSONL recovery backup while holding the chat lifecycle lock. If that backup cannot be created, deletion fails closed and leaves the authoritative chat intact. Ordinary standalone deletion retains its existing configured-backup behavior.

Rename must not ignore active WAL state. Source and destination coordination must prevent concurrent mutation or path collision.

Raw-file fallback behavior must be restricted to explicitly verified conditions in which no writer is active and no committed sidecar state is omitted.

## Security and Diagnostics

Storage code must:

- use canonical validated chat paths;
- preserve authorization and active-session checks;
- validate UUIDs, revisions, ranges, filenames, and storage metadata;
- use parameterized SQL;
- fail closed when destructive intent is ambiguous;
- distinguish malformed input from a stale conflict.

Do not log:

- message text;
- swipe text;
- prompt content;
- secure lorebook entries;
- private chat content.

Timing instrumentation may capture:

```text
request received
validation complete
application lock requested
application lock acquired
transaction requested
transaction started
database wait duration
mutation complete
transaction committed
response sent
```

Safe diagnostic fields may include:

- internal or anonymized chat reference;
- operation type;
- operation UUID;
- worker ID;
- base and resulting revisions;
- duration;
- conflict or rollback outcome;
- safe device metadata.

Performance conclusions must be based on measurements rather than assumptions about disk, network, or SQLite contention.

## Client Contract

Pinned toast exceptions use the existing account-settings save path, not chat storage. `accountStorage.toastExceptions` is a JSON string with `{ version: 1, rules: [...] }`; each rule stores only `level`, `title`, `message`, `mode` (`exact`, `contains`, or `any`), `suppress`, and `skipHistory`. Runtime IDs, notification history, originating payloads, and unpinned rules are not persisted. Unpinning or deleting a pinned rule updates that same account preference. Rules load after account storage initializes; malformed rules are ignored without logging their contents. This adds no chat migration, identity change, or locking mechanism.

The browser must:

- create stable message and swipe UUIDs before persistence where required;
- preserve identity through rendering and hydration;
- avoid treating DOM position or array index as durable identity;
- reuse the entity UUID when retrying persistence of the same entity;
- reuse the operation UUID for retry of the same logical mutation;
- create a new operation UUID for a genuinely new mutation;
- send the current known base revision;
- update its revision from the authoritative response;
- serialize active-chat revision changes through one acknowledgement-gated queue;
- assign the latest acknowledged base revision only when an operation reaches the head of that queue;
- keep a debounced save flush as one immutable operation envelope;
- pause later operations while the head operation has no acknowledgement;
- retry transport failures and retryable HTTP responses with the same operation UUID and identical request body;
- handle conflicts explicitly;
- never represent partially hydrated state as complete authoritative state.

Automatic last-write-wins behavior requires an explicit product decision and dedicated tests.

### Browser revision ownership and conflict recovery

The active chat key changes on replacement even when reopening the same chat. Initial loading and validated authoritative replacement establish the synchronized revision. Partial reads fill gaps at that revision. A stale prefetch is discarded. A foreground read that sees a different revision waits for queued acknowledgements, rechecks the active key and revision, and can retry once before requesting reconciliation. A matching save session provides attribution only.

An ordinary mutation advances the base revision exactly once. A no-op may retain the base. The browser applies acknowledged effects before dispatching the next mutation. Memory Books validates its captured source and progress separately, so an unrelated append may intervene. Its previous_revision and chat_revision must describe a contiguous change for local application. Explicit client progress and rollback writes carry a validated session ID. Independent background application clears that ID.

The internal queue returns saved, saved_requires_sync, rejected, uncertain, failed or blocked. Blocked calls have no HTTP response. A committed operation can require reconciliation, including an unexpected revision, a deduplicated append with a gap or a refused local effect. In those cases the public persistence result remains saved, but the chat cannot continue deletion, automatic swiping or new generation admission. Callers check synchronization again inside queued admission. Existing captured admission retries retain their job ID and source.

Transport retries reuse the operation UUID, original base and request body. Each attempt has a 15-second deadline through body consumption, within a three-minute total retry window. Exhaustion releases the queue and preserves the uncertain request in browser memory. Explicit confirmed retry reuses the immutable operation. A refresh at the original base cannot establish that a timed-out write will never commit. An unusable success acknowledgement gets one receipt-backed retry. A stale response after ambiguous delivery does not establish whether the first request committed because receipts are bounded to 4,096 entries. Preserve uncertain work and reconcile. Never resubmit a rejected deletion against a substituted base.

Recovery runs outside the revision queue. It waits for already-dispatched bounded requests to settle before staging a replacement, while blocking new mutations. Acknowledgements remain eligible for processing during this wait. Loaded message visibility is reconciled at update dispatch and ordinary text edits preserve persisted visibility. Full chat snapshots captured at an earlier revision require recovery. Failed replacement restores the retained loaded messages and editor state. Known contiguous effects update loaded rows. Unknown gaps require an authoritative chunked replacement. The client stages the latest tail before clearing local state, invalidates old ranges and attempts to restore a historical anchor inside a bounded window. Ordinary reloads, including deferred editor reloads and server repairs, cannot discard protected drafts. Only a successful replacement resumes ordinary persistence.

Keep my changes pauses writes and generation placement. Draft text stays in browser memory and can be copied. Confirmed refresh discards local edits and pending metadata. Explicit chat navigation can also discard protected local work after separate confirmation that a pending save may still commit. The originating recovery and local draft state must still match the confirmation, and the destination must be available. Discarding locally does not cancel server writes or acknowledge detached generation recovery. Automatic reloads and destructive operations remain guarded. The browser resumes generation recovery against the refreshed chat. Unresolved completed jobs remain subject to the existing seven-day retention period. A committed placement requires synchronization before another placement can run.

Group greeting saves initialize the revision from the initial read and adopt the first save acknowledgement through the revision queue. Both storage companions are checked before treating a group chat as absent. SQLite takes precedence when both exist. JSONL-only histories remain migration or import inputs. SQLite reads require matching persisted identities. Protected navigation stages stored destinations after confirmation. First-save reconciliation uses the captured destination filename, including temporary chat renames. Debounced chat and metadata saves remain paused during recovery. Automatic STMB operation review resumes after successful authoritative replacement.

Manage Chats exports flush pending changes only for the active owner and chat. An unfinished edit, failed flush, deferred mutation, changed active identity, or unresolved recovery blocks that chat's export. Exports of other stored chats read their server versions independently.

Direct background chat saves may coalesce for up to two seconds. A user-visible generation is an explicit persistence barrier: the client cancels any remaining coalescing delay, starts the already queued shared save runner, and awaits its acknowledgement before changing the generation target or submitting a provider request. Generated swipes cross that barrier before entering swipe mutation state, and group regeneration crosses it before deleting the prior generated replies. This promotion changes only when the existing save starts; it does not create another dirty save, revision envelope, or transaction.

If a hook requests a chat save during a generated swipe, the queue holds that save until the swipe completes or rolls back. Only the active swipe can proceed past that deferral during generation preflight and provider admission. Failed writes and changes to the generation source still block admission.

## Verification

Use package scripts directly. Do not use `npx`, `bunx`, or equivalent wrappers.

Focused static checks may include:

```text
node --check src/sqlite-manager.js
node --check src/endpoints/chats.js
node --check src/chat-paths.js
node --check src/endpoints/groups.js
node --check migrate-sqlite.js
git diff --check
```

Tests must cover the semantic operation, not only isolated SQL helpers.

Required categories include:

### Storage

- pre-current database upgrade;
- UUID backfill;
- bounded reads;
- coherent multi-query reads;
- raw export with committed WAL state;
- WAL and SHM cleanup;
- interrupted migration or upgrade recovery;
- rename and delete lifecycle safety.

### Messages

- create with client UUID;
- duplicate operation retry;
- duplicate entity UUID under a different operation;
- append and insert;
- edit and delete by UUID;
- truncate after UUID;
- explicit truncate-all;
- move, reorder, and clone;
- preservation of unaffected UUIDs, content, and order.

### Swipes

- create with client UUID;
- add and select by UUID;
- edit and delete by UUID;
- delete selected and non-selected swipes;
- deterministic selection after deletion;
- reorder;
- regeneration preserving history;
- prevention of cross-message effects;
- preservation of metadata;
- duplicate retry prevention.

### Revisions and idempotency

- correct and stale base revisions;
- two requests from one base revision;
- duplicate operation delivery;
- operation UUID reused with conflicting payload;
- one revision increment per successful semantic operation;
- no increment after rollback, conflict, or idempotent replay.

### Rollback

Inject failure during:

- add/select swipe;
- truncate;
- regenerate;
- import or restore;
- message reordering.

Verify no partial data, selection, ordering, revision, or operation record remains.

### Multi-device and multi-worker

- two devices from one revision;
- delayed stale request;
- incorrect client clocks;
- device metadata recording;
- separate connections or processes;
- concurrent same-chat and separate-chat writes;
- writer waiting and busy timeout;
- stale revision after waiting;
- worker termination during a transaction;
- coherent reads during writes;
- authoritative final state.

### Compatibility

While legacy paths remain, verify:

- loaded-range writes preserve unseen messages;
- stale revisions are rejected;
- submitted UUIDs match authoritative ranges;
- partial hydration cannot trigger full replacement;
- empty payload cannot clear a chat;
- replacement requires explicit authorized intent;
- migrated data cannot be overwritten by an unguarded compatibility route.

## Implementation Stages

1. Inventory routes and reproduce deterministic failures.
2. Establish message and swipe identity invariants.
3. Implement explicit transactional operations.
4. Add operation idempotency and device metadata.
5. Validate multi-worker behavior and locking.
6. Restrict and remove ordinary replacement paths.
7. Validate migration, recovery, and performance.

Each stage must remain reviewable and state:

- invariant established;
- files changed;
- behavior changed;
- tests added;
- compatibility impact;
- migration impact;
- remaining risk.

## Completion Criteria

The storage-engine conversion is complete.

The mutation architecture is complete only when:

- deterministic failures have identified root causes and regression tests;
- ordinary mutations use stable message UUIDs;
- swipe operations have stable identity semantics;
- new messages and swipes can be identified before persistence where required;
- one semantic operation uses one transaction;
- revision validation and increment occur inside that transaction;
- injected failure leaves no partial logical change;
- duplicate delivery does not duplicate effects;
- stale requests do not overwrite newer state;
- client clocks do not determine authoritative order;
- multi-device conflict behavior is defined;
- multi-worker behavior is tested;
- ordinary edits do not rebuild unrelated rows;
- full replacement is restricted to explicit replacement operations;
- empty or partially hydrated payloads cannot clear a chat;
- unaffected message and swipe UUIDs survive mutations;
- migration and recovery are tested;
- loaded-range and generalized replacement writes have a defined removal path.

The goal is not merely that native SQLite writes succeed.

The goal is a coherent database contract in which every user-visible chat action has stable identity, explicit semantics, one atomic transaction boundary, server-authoritative revision behavior, idempotent retries, deterministic tests, and defined recovery.

## Superseded Architecture

The former storage architecture used `sql.js` to load the complete database, mutate it in memory, call `db.export()`, and replace the complete file. It must not return as a fallback for ordinary reads or saves.

The legacy client-authoritative mutation model is also being superseded.

Native SQLite must not become merely a faster container for:

- full-array replacement;
- loaded-range splicing;
- index-based identity;
- deletion inferred from absence;
- routine delete-and-rebuild behavior.

The completed architecture uses SQLite as a database: stable identities, bounded reads, explicit mutations, constraints, atomic transactions, revisions, idempotency, and defined recovery.

### Active-chat revision operations

Direct and group SQLite message updates validate revision, message identity and swipe state before comparing persisted content. An identical update returns the current revision and records a receipt when an operation ID is supplied. It leaves the header, message row and activity timestamp intact. Removing legacy transient fields counts as a storage change. A retry replays the original receipt under the logical chat lock.

Before parking an admitted generation, navigation waits for independent SQLite edits and metadata saves within the existing ten-second deadline. It checks every observed result and revalidates the source and delivery owner before disconnecting. Failed or timed-out saves block the switch and retain their normal recovery paths. The streaming placeholder stays under generation ownership. Navigation rechecks pending work after group and swipe cleanup.

Chat-header metadata changes, visibility changes, persona synchronization, adjacent message moves, and group incremental message updates use the shared acknowledged client queue and SQLite operation receipts. An adjacent move addresses both messages by UUID, verifies their persisted adjacency, and swaps only their ordering values in one transaction. Receipts are checked under the logical-chat lock before stale-revision validation, including for validated no-ops. Group incremental updates resolve the persisted wrapper by `aikobots_message_uuid`; a supplied positional message ID is compatibility metadata and must match the UUID-resolved row.

An open message or reasoning edit, including its final-save window, is protected client state. Full-window redraws and STMB planner chat reloads are rejected or deferred until the user saves or cancels; generation remains blocked for the same interval. Same-chat refresh events preserve that protection and its deferred reload, while a genuine group, character, or chat identity change discards both. Async edit work uses the group, character, and chat identity captured before persistence starts; if that identity is no longer active after an awaited event or save, the client abandons the remaining persistence and recovery UI instead of applying them to the newly active chat. A failed automatic or final edit save leaves the draft open, or reopens it from the locally edited message, instead of replacing it with a server reload. This is UI draft protection, not client-authoritative conflict resolution or an offline mutation outbox: persisted writes still require the normal server revision acknowledgement, and a deferred authoritative reload runs after the edit closes.

STMB post-memory auto-hide is durable chat visibility state and must use the normal persisted visibility path. Direct and group chats use revision-checked visibility endpoints that update only the requested SQLite message rows, including unloaded historical ranges. After acknowledgement, the client reconciles matching messages already present in its sparse cache and updates rendered visibility in place; unloaded rows remain absent until a later bounded read. A browser-only `is_system` change is insufficient because later incremental message appends do not rewrite historical rows, while reloading the whole chat solely to reconcile this bounded mutation would discard the user's current history window and scroll position.

### Detached response authority

Account Actions → My Generation Jobs reads all account-owned `queued`, `running`, and `cancel_requested` jobs through `GET /api/backends/chat-completions/generations/active`, including jobs without recovery metadata. The read selects job IDs, states, creation/activity timestamps and only the chat ID, group ID and character avatar needed for labels. The browser resolves names from its group and character lists. For jobs without recovery metadata, admission stores only the chat ID and optional character avatar in the nullable display_chat_json column added by the existing immediate migration. Older jobs without either source retain their UUID. The read performs no cleanup and returns server time and the existing stale threshold with `Cache-Control: no-store`. Ownership comes only from the authenticated account. Displayed patron and effective concurrency limits reuse the scheduler's validated configuration; running and cancellation-requested jobs occupy slots, and maximum outstanding jobs equals concurrency plus queue allowance. Creation age includes queue time; missing activity is only a possible-stall indicator. Manual refresh rereads shared SQLite across workers. Individual cancellation reuses the existing authenticated endpoint and durable browser cancellation helper, without deleting saved messages or changing cancellation timing. No new locks are required.

Chat-completion provider work is owned by a detached server job after the create request is acknowledged. Job state, queue metadata, slot classification, and replayable generated SSE events live in `DATA_ROOT/_generation-jobs/jobs.sqlite` under WAL mode with `synchronous = NORMAL`, so creation, scheduling, reconnect, and cancellation requests may land on any PM2 worker. Admission, idempotency lookup, and claims use immediate transactions. The client supplies an idempotency UUID; reusing it with a different request hash or recovery target is rejected, while an exact retry is resolved before concurrency limits are checked. Same-origin generation requests carry the HTTP-only login session cookie, and the server derives `request.user.profile.handle` from that session; client-supplied handles are not trusted. Prompts, secure lorebook entries, keys, bindings, hidden metadata, provider credentials, and provider request bodies remain only in the owning worker's memory and are never stored in the job database.

Ordinary SQLite chat generation uses a versioned preparation envelope instead of sending prepared chat messages to `/generations`. The envelope identifies the direct or group chat, expected revision, tail-message UUID, generation mode, frozen provider settings, and content-free resource references. Client-only interceptors plus provider, proxy, logit-bias, and tool-schema validation run before the user-message mutation; after that mutation is acknowledged, the browser reuses the frozen provider request rather than repeating those waits. The browser prompt-injection snapshot excludes chat vectors because the owning worker's vector interceptor is authoritative.

Generation waits for the current connection profile and World Info preset, completes browser preparation, and flushes deferred/in-flight metadata and chat writes. It then enters the same acknowledged-operation queue as chat saves, captures the current revision and anchor, and holds that queue until admission responds. Later saves remain queued, not discarded. The server reads the authoritative header and messages under the existing cross-worker logical-chat save lock, validates the exact revision and tail UUID, and only then creates the job. Acknowledgement includes `snapshot_admitted: true` and `accepted_revision`; a stale source returns HTTP 409 with a fixed error code and request ID before any job or provider call is created. Duplicate admission validates the original request fingerprint and recovery target and returns the original job without recapturing the source, including on another worker after subsequent chat edits.

Admission releases the browser save queue on Stop, transport failure, or a 15-second timeout; it does not retry submission while holding that queue. Before admission, the browser compares current metadata against its in-memory preparation capture. Saving unchanged metadata may advance the revision, but changing metadata rejects that preparation instead of submitting stale prompt context with a newer revision. This comparison is never persisted or logged.

The owning worker keeps the admitted snapshot in memory, releases the storage lock, waits for a scheduler slot, and performs prompt assembly and provider dispatch. Referenced lorebooks remain resolved server-side during assembly; this boundary does not freeze independent lorebook edits. Chat edits and saves may continue after admission, and existing reply-save conflict checks still prevent ambiguous overwrites. The job fingerprint uses only versioned routing and nonce fields; prompt text and resolved resources are excluded from durable metadata. No persistent prompt snapshot is introduced. Roll out the matching frontend and all workers together using the existing generation drain; older servers cannot satisfy the new browser acknowledgement check and must not be silently accepted.

The job database automatically adds `generation_cancellations`, keyed by generation UUID and hashed user identity, with a creation timestamp. Cancelling a not-yet-created job records a seven-day tombstone. Cancellation and creation use immediate SQLite transactions, preventing delayed admission on another worker from creating a cancelled job. No chat identity or message format changes are required. The browser retains cancellation intent and recovery until a successful cancellation response confirms the same job ID and a cancelled, cancellation-requested, or terminal state. For managed Google jobs, the browser keeps the cancellation intent unconfirmed and retains pending recovery if the job state is `cancel_requested` or `deferred`, or if the Google status is `unverified`. Failed requests are retried during workspace refresh and reconnection. Confirmed cancellation IDs remain in session storage for seven days to suppress stale recovery-index responses; Only IDs, timestamps, confirmation flags and the cancellation intent are stored. The active tab sends user_stop, automatic_abort or discard. Missing intent defaults to automatic_abort. The immediate cancellation transaction ignores automatic aborts for Google checkpoints and accepts discard only for terminal recoverable results.

Secure lorebook entries are resolved only inside the owning worker during server assembly and are not returned to the browser or written into generation metadata, recovery state, errors, or logs. Built-in chat-vector rearrangement runs in the same server extension stage when its configured embedding source is server-capable. Enabled client-only prompt interceptors retain the direct `/generate` path; those requests cannot be parked until browser preparation has finished. STMB, custom generation requests, and the internal provider dispatcher also retain the direct route contract.

Scheduling is shared across workers but does not require PM2: one Node event loop can own multiple concurrent provider calls. `generationJobs.maxConcurrentGlobal` is divided into general slots and `reservedFirstGenerationSlots` first-generation-only slots. A first generation is the oldest queued job for a user who has no running job; it may claim either pool. Other jobs use only general slots. General claims prefer first generations, then secondary generations; a secondary waiting at least `secondaryPriorityAgeSeconds` joins normal general-pool FIFO priority without becoming eligible for a reserved slot. Classification is recalculated after every claim or completion and running calls are never preempted. Standard users may run one generation at a time; patrons and admins may run `maxConcurrentPerUser`. Every user may additionally retain up to `maxQueuedPerUser` waiting jobs. Accounts-disabled installations receive the same running entitlement as admins.

An unsuccessful owner claim backs off from 250 milliseconds to a jittered maximum of one second. Queued owners remain live through the same 15-second durable owner heartbeat used by running jobs rather than writing on every claim poll. Before calculating capacity, each immediate claim transaction finalizes only stale jobs in `cancel_requested` without a Google checkpoint. A stale queued job still counts toward the account limit. A stale running job still occupies a slot. For eligible Google background jobs with a saved interaction ID, another worker can take over the stale lease and resume retrieval in the same slot.

The configuration keys and defaults are:

| Key | Default | Meaning |
|---|---:|---|
| `generationJobs.maxConcurrentPerUser` | `2` | Patron/admin running limit; standard users remain capped at one running job. |
| `generationJobs.maxQueuedPerUser` | `2` | Additional waiting jobs admitted per user, regardless of patron status. |
| `generationJobs.maxConcurrentGlobal` | `20` | Maximum provider calls running across all workers. |
| `generationJobs.reservedFirstGenerationSlots` | `4` | Portion of the global limit unavailable to secondary jobs. |
| `generationJobs.maxQueuedGlobal` | `10` | Maximum admitted jobs waiting for a slot. |
| `generationJobs.secondaryPriorityAgeSeconds` | `60` | Wait before a secondary gets normal general-pool FIFO priority. |

For jobs outside the Gemini recovery lifecycle described above, the following rules apply. Closing, suspending, or intentionally parking the stream connection does not cancel provider work. Three missed 15-second server-owner heartbeats indicate uncertain delivery, not a failed generation. Stream readers return a retryable HTTP 503 before headers or close the stream without a terminal event after headers, allowing existing reconnect/recovery to resume. Queued/running jobs retain their state, scheduling slots, recovery routes, and ability to accept later output; retention cleanup does not delete nonterminal jobs solely because their heartbeat is old. Only an already requested cancellation may be finalized under the shared write transaction after its owner stops reporting. Failures remain unresolved so the tab can display a red failed state until output is saved or the user explicitly discards it. Cancellation resolves immediately. An explicit cancellation request durably changes shared state before the owning worker aborts its provider request, so cancellation wins a concurrent completion transition. On `SIGINT` or `SIGTERM`, a worker rejects new generation ownership and waits for its detached generations before cleanup. A crash, `SIGKILL`, OOM kill, or host failure cannot be recovered by another worker because the sensitive request is not persisted: without an explicit cancellation, such jobs remain pending and occupy capacity. Heartbeat age alone cannot distinguish a paused owner from a dead one; automatic dead-owner cleanup would require proof of owner death.

A foreground generation stores a strictly validated, content-free recovery route with the shared job and in a versioned multi-job `sessionStorage` registry, whether the provider response streams or completes as one body. The route contains generation and chat identities, including the stable character avatar filename alongside the transient character-array index, a stable tail-message UUID, a preassigned output-message UUID for appends, generation type, and optional swipe target; it contains no prompt or output content. Character recoveries match by avatar after reload; the array index is used only for records created before the avatar field existed. If a recorded avatar no longer resolves, recovery does not fall back to a potentially different character. Once job creation is acknowledged, deliberate tab parking stops only foreground delivery or result polling and loads the selected authoritative chat directly; for streaming responses it also discards the unsaved browser placeholder. Group chat switching and new-chat creation flush pending mutations before changing the chat ID; they do not follow that barrier with a redundant whole-chat compatibility save. Cross-owner tab navigation selects its unloaded destination without attempting to persist it. Chunked character and group chat reads with an omitted or null range start return the most recent requested message count. An explicit zero requests the beginning of the chat. Direct and group chat loaders both require the initial chunk to include the authoritative latest tail, refetching that window before rendering when a server returns the head range. Reopening the same authoritative chat then verifies the tail anchor, replays durable output, and commits through the existing revision-checked mutation. Preassigned identities and the content-free continuation marker prevent duplicate application after a lost acknowledgement. Parking a group response stops the current group wrapper after that response; reopening resumes that response through the same commit path before any continuation can proceed.

Navigation waits for the generating swipe to release its UI before clearing the source chat. A parked swipe skips rollback and persistence even if streaming already created its target slot. Only the recovered result may commit that slot.

The existing recovery JSON also retains the validated provider identifier and optional requested model from the admitted request, streaming mode and multi-swipe capability. Delivery uses the captured provider and transport mode independently of the selected connection profile. Automatic reply recovery writes the original provider and model into message and swipe metadata. Legacy records retain their original serialization, use response-format detection if the provider is absent, and leave unavailable attribution fields blank. An unreadable detached response with no usable output leaves its job unresolved and restores any ephemeral streaming mutation before retry. No database schema migration is needed.

If navigation fails after parking a stream, the browser refreshes the original chat through the normal recovery path. Until the saved tail is verified, the parked output UUID cannot establish placement. The generation `/resolve` endpoint accepts an owner acknowledgement without reading the chat, so a failed refresh must leave the job unresolved.

Cancellation and force push require an active session. When another session takes over, the read-only tab suspends requests until reload and immediately parks foreground delivery, including pending admission and result polling. It sends no cancellation request and leaves the recovery route intact. The owning worker continues any admitted detached job. The active session can resume it when the matching chat opens, subject to the usual identity and revision checks. Direct `/generate` requests have no detached job to resume.

The authenticated recovery index is capped. When discovery succeeds but omits a local job, the browser verifies its individual status and recovery route before replay. Failed reads leave local records intact. A resolved job is forgotten silently. Only an original in-memory admission may retry submission after a missing job. New group jobs retain the speaker avatar for placement across sessions.

When the saved target has changed, the active chat waits for completion and requires a placement or confirmed discard. `POST /api/chats/generation-recovery` checks ownership, the active session and the saved chat identity under the logical chat save lock. Preview looks up the current anchor by UUID across the whole SQLite chat. Decisions require the preview revision. Placement inserts after the anchor, appends at the end, or adds alternatives without changing the selected swipe. A continuation alternative combines the previewed current text and the recovered fragment. The generation UUID identifies the operation receipt. The chat transaction commits before the job is resolved in the separate generation database. A retry checks the saved output UUID, swipe UUID or continuation marker before writing again. Discard resolves the job without editing chat history. No schema migration is needed. Roll out matching workers and frontend together after draining generations.

Heartbeat age alone never makes an unfinished job eligible for deletion. Completed recoverable jobs that have not yet been saved to chat are retained for seven days. Resolved completions are retained for 24 hours after resolution. Cancelled jobs, failed jobs and non-recoverable completions are retained for 24 hours after they finish; deletion is opportunistic after those minimum windows.

Replay delivery failures do not establish provider failure: HTTP 408/425/429 and 5xx receive bounded reconnect attempts; other HTTP failures retain recovery without repeatedly retrying access. Exhausted delivery, rendering failures, and failed final-save verification leave the job unresolved and show a localized pending-recovery notification. Returning online or activating that notification retries the current chat after a successful authoritative reload. Failed or deferred reloads cannot acknowledge optimistic message/swipe UUIDs, replay output, or cancel the job. A committed append UUID, continuation generation marker, or swipe UUID prevents duplicate application; uncommitted output uses the existing validated mutation path. Failed provider jobs may still replay partial output and are not acknowledged merely because they failed. Explicit Stop/cancel and invalid-target protection remain unchanged. No schema or locking changes are required.

The browser message shown while generation is streaming remains ephemeral display state. When a stream finishes, the client sends one explicit SQLite append or update mutation, waits for its acknowledged revision, reads that message back from the server by logical position, validates its stable message UUID, and replaces the ephemeral browser object and DOM with the canonical SQLite row. Completion events run only after that replacement. Foreground generation controls remain unavailable through this final mutation, authoritative read-back, recovery acknowledgement, and completion events; an auto-swipe or auto-continue transfers that busy state directly instead of exposing an idle send control between chained generations.

Generic range saves are deferred until both the final streaming mutation and authoritative read-back settle. An explicit chat flush waits for the same boundary, while an explicit server refresh discards deferred browser-save state. This prevents a courtesy streaming display or a delayed save timer from becoming authoritative or leaking into another chat.

### Default content character index

Before user content seeding, every server worker scans `DEFAULT_CONTENT_ROOT/characters` for pushed PNG files and appends missing character records to `DEFAULT_CONTENT_ROOT/index.json`. Reconciliation uses the existing cross-worker default-content directory lock and atomic index replacement, so concurrent PM2 startup and character publication cannot lose one another's entries. Existing records are preserved and the startup refresh never removes files or index entries; a missing or malformed index is not guessed or replaced.

### Recommended Chat Setup persistence

Each configured character carries only a stable opaque `data.extensions.aikobots.recommended_chat_setup_key`. The key survives renames and distribution and is removed by character duplication. It is not an authorization credential: the server-side draft also records its authorized manager handles. Exact draft source bindings are returned only by the owner/admin management API; consumer summaries expose only component availability, botmaker display name, side-prompt count/name, and the current content revision.

Draft bindings and approved setup records live under `DATA_ROOT/_templates/recommended-chat-setups`, separate from secure lorebook storage. The index is atomically replaced under a cross-worker directory lock. Published component files are immutable and addressed by character key plus an internal content hash; publication writes those files first and switches the index once. This prevents a reader from pairing old metadata with new content. Approval uses the character distribution rollback hook, and successful commit removes superseded component files. Approved complete removal deletes both component files and the published index record.

The editable lorebook source remains an ordinary user lorebook. Designation accepts only `LTM - <character> - Blank` or `LTM-<character>-Blank`; `LTM` is case-sensitive and the final `Blank` is case-insensitive. A designated source remains editable but cannot be renamed, deleted, promoted, moved to shared storage, activated, bound to a chat/character, or selected by STMB. Selecting another source or `None` releases that reservation immediately. Lorebook mutation locking encloses designation so a concurrent rename/delete cannot race the reservation across PM2 workers. Secure lorebooks use only the existing `Z-`/`9Z` programming-lorebook rules; there is no secure-LTM exception.

Configured dead lorebook names are removed from user settings and from the server-side hidden-template source and compiled bindings on successful login. Before a reference migration persists changed template source, it atomically creates a content-free compile-pending marker; only a successful compiled-binding write clears that marker. Later login cleanup retries marked compilation even when the dead-name migration is already a no-op. Hidden-template cleanup, source saves, and compilation share the cross-worker lorebook mutation lock so concurrent admin requests and PM2 workers cannot interleave their filesystem writes.

Successful login also removes legacy `charLore` rows from both `world_info` and `world_info_settings.world_info` for characters explicitly present in hidden-template source assignments. Global template rules alone do not qualify a character. Matching uses the template character key (trimmed, with an optional avatar-image extension removed); dots within names are preserved. Global selections, persona links, character-card metadata links, and unassigned characters are unchanged by this cleanup. It holds the lorebook mutation lock followed by the settings/personas lock through the atomic settings write, and aborts without writing settings if the template registry cannot be read. It is repeatable and runs on login, not ordinary reload; no chat data is migrated.

The server-only secure lorebook index remains authoritative if a data-directory copy or restore drops a single-owner lorebook symlink. The repository may resolve that indexed entry through the exact backing file recorded for its owner, provided that file still exists and is readable; it remains classified and access-controlled as secure. A missing index record, missing backing file, non-symlink object in secure storage, or unreadable target is never accepted through this recovery path.

Secure and shared-secure index records optionally contain `standaloneUniverse`: absent preserves legacy behavior, `true` publishes only the name for global opt-in, and explicit `false` records withdrawal. Owners/admins update it through `/api/worldinfo/standalone-universe` with `{ name, enabled }`, under the existing cross-worker lorebook mutation lock and atomic index write; shared books still require checkout. Edits, ownership changes, and secure/shared conversions preserve the designation. Demotion removes the secure record and its designation. Existing secure rename restrictions remain in effect. No migration is required.

Standalone-universe catalog and global-filter reads use the regular index normalizers: single-owner legacy `.json` keys map to canonical names, with canonical entries taking precedence; shared indexes retain their existing rules that omit `.json` keys and records without owners. Normalization is read-only and preserves content-free, fail-closed catalog errors.

Settings bootstrap and `/api/worldinfo/list` expose `standalone_universe_names` separately from management lists. Global selection and World Info Locks can use these names without gaining entry access. Presets retain names only for secure books. `world_info.standaloneUniverses` and preset `standaloneUniverses` remember public selections for offline withdrawal notices. A successful catalog refresh removes withdrawn selections for ordinary users; failed refreshes preserve them. Visible clients with selected universes refresh every 60 seconds and on tab return, and presets refresh before application. Server global resolution independently blocks withdrawn secure books before source deduplication, preserving owner/admin access, ordinary local shadowing, and character bindings. In-flight prepared generations are unchanged. Catalog/index failures fail closed with content-free errors rather than being treated as withdrawals.

Submission copies the current ordinary source and selected side-prompt set into the submission directory under `DATA_ROOT/_system/character-submissions`. Missing, renamed, non-matching, or incomplete sources fail before a review record is created. Pending and rejected staged files never affect the published setup. Manual and automatic approval publish the staged components together with character distribution. Selecting `None` stages removal while leaving the previously approved setup available until that removal is approved.

STMB side prompts remain in each user's `stmb-side-prompts.json`, but reads now include a content revision and whole-document saves require the matching revision. Setup installation uses the same repository's cross-worker locked mutation so an install cannot silently overwrite a concurrent edit from another tab or PM2 worker. The generic file-upload endpoint cannot replace this file.

Built-in STMB memory, consolidation, side-prompt, Compaction, and Memory Assistance bodies follow the active German, French, Japanese, or Portuguese UI locale. Their prompt documents and module settings retain signatures for the last installed built-in text so a locale change can replace only an unchanged built-in; custom presets and user-edited built-ins are preserved. Built-in display names remain English. Memory Assistance translations are copied from the STMB reference repository; the reference's Brazilian Portuguese strings are used for Aikobots' supported Portuguese locale. The new message-aware Topical Clip default remains English because the reference commit intentionally deferred translations for that revised prompt; its translated UI strings are still copied unchanged.

STMB settings version 8 adds normalized Narrator Active Cast drawer position and collapse state. Version 7 added the normalized Memory Assistance mode and migrated the legacy after-memory checkbox without overriding an explicitly disabled mode. Version 6 added normalized per-character Memory Book locks keyed by the character avatar identity. A lock stores only the character and lorebook names, applies only in manual mode, follows character rename/edit/delete lifecycle events, and remains present but visibly broken when its lorebook is deleted so the user can repair it explicitly. Version 5 replaced duplicated provider configuration for new profiles with a reference to a central SillyTavern connection profile. STMB still stores optional model and temperature overrides; model resolution is per-run entry, then saved STMB override, then the connection profile model, and fails when all are empty. Existing direct-provider profiles remain intact until the user explicitly rebinds one, at which point duplicated provider, endpoint, and API-key fields are removed. Queued jobs persist a non-secret connection snapshot and a secret identifier, never the raw secret value, so later UI connection changes do not alter an already queued request.

### STMB Narrator Mode metadata and writes

Narrator Mode is opt-in chat state at `chat_metadata.STMemoryBooks.narratorMode`: `{ version, enabled, members, activeCastIds }`. Members have stable opaque IDs, display names, ordinary-user lorebook assignments, and retirement state. A deleted assignment is cleared without deleting the identity and disables the mode until repaired; rename migration rewrites the assignment. Each user or assistant message records the generation-time snapshot at `extra.STMemoryBooks.narratorCast` as `{ version, memberIds }`. Swipe metadata owns an independent snapshot, and continuation updates merge participant IDs before the existing SQLite append/update mutation.

Scene capture derives participant IDs from persisted message metadata, including sparse server-backed ranges, but never adds that metadata to model-visible scene text. Fully tagged assistant responses are authoritative. Interactive legacy scenes require cast confirmation; non-interactive `/stmb-catchup` rejects legacy Narrator ranges. Durable memory jobs use a discriminated `multiCharacterSnapshot` with `mode: "group" | "narrator"`; the legacy `manualGroupSnapshot` remains readable as group mode. Snapshots contain only identities, member names, lorebook names, bindings, and selected participant IDs—never lorebook entries, keys, or secure metadata.

Narrator saves reuse `/api/stmb/save-group-memory` and the cross-worker lorebook transaction. `routingMode: "narrator"` requires distinct ordinary-user books, writes `STMB_narratorParticipantIds` to the canonical entry and `STMB_narratorOwnerIds` to character copies, and skips native character filters and STLO mutation. Consolidation collects those IDs from committed source entries server-side; regeneration preserves them while choosing the group prompt for canonical entries and the character prompt for owned copies.

World Info preset character locks use the character avatar filename as their stable client identity and move that key when the character file is renamed. The core loader also retains the legacy display-name map used by WorldInfoLocks v1.10.5. A legacy name is copied to the stable map only when it matches exactly one current character; duplicate or missing names remain untouched as compatibility fallbacks rather than being guessed or discarded. Chat locks retain the existing `worldInfoPresetLock` chat-metadata key and therefore use the normal acknowledged chat save path and SQLite chat transaction behavior.

### STMB Memory Assistance and Topical Clip message sources

Find in chat and Extract share revision-bound, read-only message search. Highlighted text, Find in chat, and the Topical Clip editor's **Extract…** button open the same picker. Search matches literal, case-insensitive active message text, including hidden messages by default; it never searches alternate swipes or lorebook data. SQLite search uses keyset batches of at most 500 messages and returns at most 50 bounded previews per page. Full text is fetched only for expanded or selected messages. This remains an O(history size) scan; an index is the upgrade path if measured latency warrants one. JSONL-only chats require conversion before search.

`POST /api/chats/find-messages` accepts `chatRef`, `query`, `hiddenOnly`, `cursor`, `revision`, and `limit`; it returns preview records, a revision token, and `nextCursor`. `POST /api/chats/read-selected-messages` accepts `chatRef`, `revision`, and up to 500 `{index, uuid, hash}` identities, optionally requesting the immediate `before` or `after` neighbor of one identity. Both resolve paths inside the authenticated user's chat directories. SQLite reads use read-only, existing-file-only database handles and validate revisions and identities within one read transaction; they cannot recreate a concurrently deleted chat or upgrade its schema. No process-local snapshot or lock is required. A changed revision returns 409 and requires a fresh search. Pending committed edits are flushed through existing acknowledged saves before searching; unfinished edits are not submitted.

Topical Clips can now capture explicit, noncontiguous messages instead of a range. Compilation retains original logical numbers and chronological order, includes explicitly selected hidden messages, and never changes visibility or chat content. The existing version-2 `last_message_source` gains a `mode: "selection"` variant with `chat_id`, `chat_ref`, `revision`, and `message_hashes` containing `{id, uuid, hash}`. Existing range metadata remains valid. A draft uses the validated source snapshot captured before generation; later chat activity does not rewrite that draft's evidence. Existing lorebook revision checks still govern saving. No database schema migration is required.

Memory Assistance is integrated into the core STMB job queue rather than loaded as an extension hook. It is disabled by default. After a successful manual or automatic memory save, each ordinary-user target Memory Book receives a dependent job according to the selected mode; secure and shared-secure books are rejected before their contents are loaded. Jobs keep the already captured scene, non-secret connection snapshot, and source range, and never persist lorebook contents in queue state. More than five candidate Clips requires the existing durable approval flow, so another PM2 worker can resume the job without relying on process-local state.

Suggested updates are stored in a disabled, non-vectorized `Memory Assistance (STMB SidePrompt)` entry. Report creation and replacement use expected-absence or full-content-hash checks, and applying a suggestion adds expected title and Clip-type checks to the existing `/api/stmb/update-entry-by-uid` transaction. All identity and hash checks occur while the cross-worker lorebook mutation lock is held. A concurrent edit therefore returns a typed `409` instead of overwriting the newer Clip. Secure lorebook names, bindings, content, keys, and hidden metadata are not returned or logged by this workflow.

Topical Clip metadata version 2 may include both selected Memory entries and an authoritative chat-message range. Message capture resolves the numeric range through the existing SQLite reader and records boundary UUIDs plus non-content message hashes; it does not toggle message visibility or rewrite the chat. Legacy histories require conversion before range capture. Memory Assistance stores the generating scene's start and end message numbers on each suggested topic and pre-fills them when that suggestion opens the same core Topical Clip editor. The editor's auto-accept action closes after validation, generates in the background, and removes the originating suggestion only after the established revision-checked lorebook save succeeds.

Opening Memory Books settings in a manual group chat reconciles configured character-lorebook bindings with STLO character filters. Shared character books are grouped into one target and the existing `/api/stmb/sync-group-stlo` transaction re-reads, updates, and saves all changed lorebooks under the cross-worker lorebook mutation lock; missing, reserved, canonical, and unbound books are skipped by the client. The operation is idempotent. The client sends only lorebook names, storage classes, and character names, and the endpoint never returns or logs lorebook entry content.

The selected installed resources are stored in ordinary chat metadata (`world_info`, `STMemoryBooks.sidePromptAfterMemorySetKey`, and content-free setup provenance). For SQLite chats, the existing revision-checked metadata mutation persists those bindings without replacing message rows. A pristine temporary direct chat is persisted only after the user confirms Apply; group chats are not supported by this feature.

### User storage alert state

User-account read-modify-write operations, including patron grants, enable/admin changes, password recovery, display-name changes, and activity timestamps, acquire a per-handle directory lock under `DATA_ROOT/_user-record-locks`. The lock key is a SHA-256 handle digest, so handles are not exposed in lock paths. This prevents PM2 workers from replacing one another's user-record fields with stale copies; missing `patron` values remain equivalent to `false`.

Once-per-day user storage alert state lives at `DATA_ROOT/_storage-check/storage-check-alerts.json`. It remains outside `DATA_ROOT/_storage`, where every file must be a wrapped `node-persist` datum. Startup atomically moves the legacy alert file to the dedicated directory when no newer state exists. Reads, migrations, and atomic replacements use the alert state's cross-worker directory lock.

### STMB branch and checkpoint copies

Direct and group branches/checkpoints use the same server-authoritative prefix-copy operation. The request identifies the selected logical message and swipe, supplies the source revision and an operation UUID, and chooses either a branch or checkpoint. The browser does not submit a full replacement chat. The target chat records a content-free copy marker and the normal SQLite operation receipt, so an acknowledged retry cannot create another target.

For group copies, the client requires the group metadata edit to acknowledge the new chat-list entry before requesting publication, and removes that entry again after a caught copy failure. Network retries reuse the copy operation UUID. This prevents a completed copy from being silently omitted because an unchecked group-metadata response failed; a hard process or browser termination between the two separately persisted resources remains a recovery case rather than an atomic cross-file transaction.

When Memory Book copying is selected, the operation acquires the cross-worker lorebook mutation lock before the source/target chat locks. It resolves bindings from the persisted source header, rejects every operation containing a secure or ineligible lorebook before publication, clones each ordinary lorebook as a complete snapshot, creates collision-free ordinary-user copies, rewrites the target bindings, and writes the target chat. A caught failure deletes only the chat and lorebook resources created by that attempt while the same locks remain held. Responses and logs contain only safe status flags and counts; lorebook names, bindings, entry content, keys, and hidden secure metadata are excluded.

Manual-mode character locks are global settings rather than chat metadata. Solo locked books are not cloned for a branch or checkpoint. In groups, locked member bindings stay on their original books while unlocked member bindings and the canonical group book are cloned normally. The client sends only a solo-lock boolean and group member binding keys to the coordinated copy endpoint; locked lorebook names are not added to the request, response, or logs.

An enabled Narrator copy ignores the solo character lock and atomically copies the omniscient book plus every declared cast book, including retired members, then rewrites all assignments in the copied chat. A chat-only copy deletes its Narrator configuration so it cannot write into parent books later.

Ordinary copies store their original lineage root and allocate `Branch N` and `Checkpoint N` suffixes under the lorebook lock. Nested copies therefore continue the root sequence. Replacing a checkpoint publishes a newly named chat and newly numbered books; the formerly linked checkpoint and its books remain untouched.

New base-memory entries persist `STMB_startUuid` and `STMB_endUuid` from an authoritative SQLite range read in addition to the legacy numeric range. By default, chat-copy operations preserve every entry and its source-chat metadata unchanged. This supports manually managed or shared lorebooks whose message metadata may describe another chat. Book-to-book references and target-chat bindings are rewritten, copy lineage is recorded, and the copied chat's processing state is clamped to its selected message.

The optional `autoRollbackApplyToBranches` setting defaults off and requires the auto-rollback master setting. Its acknowledged chat policy uses `autoRollbackPolicy.applyToBranches`. When enabled, new branch/checkpoint copies are validated and rolled back inside the existing lorebook → source/target chat lock scope, before any resources are published. Every required book, including enabled Side Prompt template targets, must have an independent ordinary-user copy. Character locks retaining parent targets, inaccessible books, ambiguous legacy ownership, disconnected summary sources, duplicate history sequences, edited snapshots, and unavailable restoration layers reject the entire copy. The existing chat-only fallback remains available. Existing copies are not migrated or modified.

Rollback resolves source boundary UUIDs through SQLite, removes memories overlapping or beyond the retained boundary and their dependent summaries, reactivates surviving sources, and restores exact Side Prompt states according to the existing rollback options. Choosing another swipe at the branch point also invalidates memories covering that changed message. Versioned streams retain the newest surviving version; an unversioned Side Prompt has only its single saved restoration layer, and a prior state still beyond the boundary is rejected. Source-owned retained UUIDs, Side Prompt chat identities and snapshots, and managed inclusion groups are remapped to the child; valid written-state fingerprints are recalculated after remapping. Unknown foreign entries are never assigned to the child by numeric position. Processing progress is recalculated when enabled. Child policy targets and per-template overrides refer to the copied books, so subsequent deletion rollback and Side Prompt runs do not mutate parent books. Chat-only copies remove the inherited rollback policy.

For legacy summaries identified only by `type` and lacking `stmbSourceEntryUids`, copy rollback checks ownership using the same message UUID range and chat ID rules as base memories. Summaries marked with `stmbSummary` or `stmbArc` and summaries with an explicit source list still require nonempty, verifiable ancestry.

When rollback deletes a source-owned Memory, its verified source UUID range is clamped to the copied message prefix and those retained child messages are saved visible (`is_system: false`) in the initial child write. The selected message remains eligible when an alternate swipe moves the rollback boundary before it. Dependent summaries and Side Prompts do not create additional visibility ranges. Existing copies are unchanged; no browser `/unhide` step or separate visibility receipt is needed for new copies.

Base-memory saves require persisted SQLite scene boundaries and their UUIDs. Legacy histories require conversion before memory creation.

### Generation transport recovery

Generation no longer performs a separate reachability ping before starting. Detached admission retries reuse the exact serialized request, generation ID, preparation nonce, source revision, and recovery metadata. Each admission attempt remains bounded to 15 seconds and runs through the existing revision queue; the queue is released between attempts and during backoff. A retry never recaptures a newer source revision. Existing SQLite duplicate-admission checks and chat locks remain authoritative across all PM2 workers; no schema changes are required.

Transient delivery failures retry for up to three minutes, with cancellable exponential backoff from one to ten seconds and respect for `Retry-After` within the remaining budget. Startup request content is retained only in page memory for explicit retry after exhaustion, and released after acknowledgement or definitive rejection/cancellation. Reload recovery stores only the established content-free routing record and never reconstructs or resubmits a missing startup request.

Finite generation/status/recovery responses have a 15-second deadline through body consumption. Streams have a 15-second header deadline and a 45-second inactivity deadline, reset by received bytes including heartbeats. A timed-out connection is replaced using the last complete SSE event ID without cancelling the provider job. Since headers can wait for server preparation, a confirmed queued/running status permits continued waiting; model generation itself has no new wall-clock deadline. Non-streaming pending results poll once per second. Confirmed provider failures require user retry rather than automatic provider restart.

Exhausted delivery retries preserve recovery and use the existing accessible reconnect action. Stop aborts transport and backoff immediately and retains the durable cancellation-intent mechanism. Recovery is still acknowledged only after authoritative chat persistence; an interrupted acknowledgement keeps the recovery record. Authentication failures, source/identity conflicts, and cancellations do not trigger automatic retries. Existing message-save queues and their uncertain-commit handling are unchanged and can still block generation separately.

### Interrupted streamed replies

Google AI Studio HTTP 503 retries and explicit Interactions stream 503 failures before generated output share one retry budget and continue under the same limit when the user switches chats. After generated output, a stream failure ends that attempt and requires a manual retry. The stored error for a confirmed 503 includes the failure code and the number of automatic retries already made. Replaying a terminal job suppresses historical retry notices. When there is no output to recover, the browser shows one 503 error and keeps the failed tab indicator until a successful retry or tab close.

Closing a recovery notification keeps the job recoverable. Confirming Cancel or Discard uses the existing generation cancellation transaction for that job only. When discovery omits the model, the browser retains the locally captured value for the same generation, chat, anchor and provider.

A terminal provider/stream error (including a 503) retains non-empty answer text through the same validated message append/update and authoritative SQLite read-back used when stopping a response. The retained reply is an ordinary message, including its unfinished last sentence; Continue keeps the existing prefix and swipe generation updates only its validated target. Tool execution, auto-swipe, and automatic continuation do not run for an interrupted reply. Rendering/validation failures and resumable or parked connections still use their existing cleanup/recovery paths.

When response reasoning stripping is enabled, an interrupted reasoning-only result saves the localized text “Only reasoning tokens were returned. No response text was generated.” instead of reasoning, including an unfinished inline reasoning block. Otherwise reasoning keeps its existing display/storage behavior. Empty output still rolls back the ephemeral mutation. Recovery is acknowledged only after a retained reply is saved and read back successfully; a failed save does not acknowledge it. No schema, locking, or UUID rules change.

### STMB entry regeneration

Regeneration runs as a core STMB client job so it is serialized with other Memory Books work and appears in the job queue. The queued record contains only the lorebook name, entry UID, and chat identity; the executor re-reads the entry instead of storing lorebook content in queue state.

Base-memory regeneration always captures its original message range through the server-side SQLite range reader, including rows outside the browser's loaded window. Capture metadata includes the current `chatRevision`. The replacement request supplies that revision plus a full target-entry hash; consolidation regeneration also supplies the explicit source UIDs and full source-entry hashes.

Every STMB lorebook endpoint that creates or updates entries holds the cross-worker lorebook mutation lock across the complete read-modify-write operation. This includes base memories, consolidations, individual entry creation and updates, and single or batched Side Prompt upserts; serializing only their final whole-file save would allow a later worker to overwrite an earlier worker's mutation with a stale read.

`POST /api/stmb/regenerate-entry` supports only ordinary user lorebooks. It acquires the shared lorebook mutation lock before the logical-chat lock, re-reads the target, source identities, eligibility, and chat revision under that lock order, and rejects stale state with a typed `409` before mutation. A successful operation preserves the entry UID and unrelated metadata while replacing only the formatted title, content, keywords, explicit source UIDs, and a parent-disable state whose referenced parent is demonstrably absent.

Each successful Side Prompt run persists one versioned `STMB_sidePromptRegeneration` snapshot containing its template key, prior output, runtime macros, chat identity, numeric range, and authoritative boundary UUIDs. Regeneration resolves that UUID range through SQLite, uses the current template and settings, requires approval, and submits `replacementMode: content-only`; the server preserves the entry title, keywords, settings, checkpoint fields, and snapshot. Normal Side Prompt runs advance the saved prior version, while regeneration produces another alternative from the same saved inputs. Entries created before this metadata exists become eligible after their next normal run.

Side Prompt output history is opt-in: account setting `moduleSettings.sidePromptVersioningEnabled` and template setting `settings.saveAllVersions` both default to false. When both are true, a normal run appends a numbered output, disables earlier versions, and leaves only the newest version enabled. With either setting off, runs update the latest output without removing older versions. Regeneration changes only the selected version's content and preserves its enabled state.

Automatic Side Prompt queue deduplication includes the set key and set item ID alongside the template, trigger, message range, and lorebook. Separate rows using the same template remain separate jobs; repeated enqueueing of the same row still deduplicates. This browser-local queue identity does not change persisted output history or cross-worker lorebook transactions.

The existing single and batch upsert endpoints accept optional `sidePromptHistory` information. History lookup, legacy adoption, sequence allocation, and archiving execute under the same cross-worker lorebook transaction as the save. Each numbered entry stores `STMB_sidePromptHistory` version 1 with `templateKey`, `chatKey`, `titleBase`, `titleSource`, and `sequence`. `chatKey` is a JSON tuple of chat kind, character avatar or group ID, and chat filename/ID. Default titles follow the template's stable key across display-name changes; resolved title overrides distinguish macro variants. Histories are scoped to the target lorebook. Changing a chat filename/ID or moving to another lorebook starts a separate history, consistent with existing chat reference semantics. Chat-copy operations continue preserving source metadata unchanged.

Titles use a minimum three-digit suffix before the existing STMB SidePrompt marker. Inclusion groups use a server-derived SHA-256 digest of the history identity (template key, chat key, title source, and resolved title only for overrides), prefixed with `STMB-SidePrompt-`. Independent histories with identical titles no longer compete in one inclusion group; default-title renames retain the same group. The client group label is not authoritative. On each history save, all versions in that history receive this identity-based group under the same transaction, including versions with old title-based or prompt-name/chat-name groups. Existing groups remain unchanged until that history is saved. Insertion order is unchanged. An unambiguous legacy output becomes version 001 on the first successful versioned save; the new output becomes 002. No migration runs at startup, and ambiguous legacy matches or duplicate sequence metadata reject the mutation. Latest-output and checkpoint reads use the same history resolution even when either checkbox is off.

Automatic archive changes refresh an intact ordinary-entry rollback fingerprint without accepting unrelated manual edits. Rollback restores/removes affected versions using the existing saved snapshots, then enables the newest surviving version in each affected history. Failed or rejected saves do not persist adoption or archive changes. No chat message rows, swipes, or identities are rewritten by sideprompt versioning.

New ordinary-user consolidations store `stmbSourceEntryUids`; legacy consolidations may recover source identity from `disabledBySummaryId` backlinks. The recovered set must be complete and exactly one tier lower. Secure lorebooks are excluded because client-side generation may not read, return, log, or fingerprint secure content or hidden metadata.

### Data Maid batched scans

The Data Maid dialog sends sequential `POST /api/data-maid/report` requests with `batched: true`, then the returned opaque `token`. Chat reference scanning uses SQLite primary-key pages, collecting image/file references and metadata together. Requests target a one-second work budget, at most eight pages, and stop after reaching 500 records; pages stop after 4 MiB or 500 records. One JSON record is indivisible: records over 16 MiB withhold media cleanup rather than loading an unbounded record. SQLite reads open existing databases read-only under the normal logical-chat lock, without migration or full export. Unresolved histories withhold dependent cleanup. Deletion rechecks the inventory even for previously issued tokens.

Each user has one private scratch file under `DATA_ROOT/_data-maid-scans`, named by a hash of their handle and kept outside user exports. Updates use atomic replacement and the existing cross-process directory lock. State contains cursors, file fingerprints, media-reference hashes, and ordinary cleanup candidates, never chat text or secure lorebook metadata. It is valid for 24 hours, replaced on a new scan, and removed on matching cancellation/finalization while valid. Abandoned state is bounded to one file per user. Completed authorization is persisted there so requests landing on another PM2 worker do not regenerate the report. Missing, partial, expired, or superseded scan tokens cannot authorize viewing/deletion.

Other cleanup categories retain their existing collectors and run one per request; these category and directory-inventory operations are not paginated. Lorebook collection runs before media scanning because its existing header reader can upgrade/checkpoint SQLite. Media fingerprints include the database and nonempty WAL; changed, added, missing, malformed, or unsupported split-tail chats withhold Images and Files. Attachment settings changes also withhold Files. Final fingerprint verification checks for changes before publishing results. This is not a frozen snapshot of ongoing chat activity: as with the previous report, later edits can invalidate a completed report. Lorebook deletion retains its existing live revalidation. Legacy non-batched clients and their authorization fallback remain supported.

## Prompt inspection snapshot retention

At server startup, files in `DATA_ROOT/_secure/prompt-inspection` last modified more than 24 hours ago are deleted. Recent snapshots are retained. Cleanup rechecks modification time under the same cross-process file lock used by snapshot writers, so concurrent PM2 workers and snapshot updates are safe. Only hashed snapshot JSON files are eligible; chat messages and their stored snapshot keys are unchanged. Expired keys return the existing snapshot-not-available response. Cleanup errors log only an error code and do not prevent startup.

## Memory Books durable operations (STMB v9.2 catch-up)

The shared `_generation-jobs/jobs.sqlite` database creates `stmb_jobs` and `stmb_job_actions` on open. The private tables hold workflow inputs, current step, account identity, authorization, lease, version, ordinary review drafts and content-free action receipts. They share provider capacity with ordinary generation jobs. The generation history and stream routes read only their original tables. A worker claims work using an immediate SQLite transaction and renews a 45-second lease. The token fences step completion. A lost provider dispatch requires explicit retry. A saved draft resumes at approval or save, and a started save uses the original chat journal for reconciliation.

The opening migration adds nullable `stmb_jobs.provider_owner` and a partial index for occupied slots. Drain older workers before upgrading because they only count unexpired leases. The scheduler records the dispatching PID and claim token in the same immediate transaction that assigns the slot. Expiry or cancellation fences the result immediately. The slot still counts toward global, per-user and reserved capacity until the provider call settles and its owner clears it. A retry waits for that release. On a single host with a shared PID namespace, the polling transaction can also reclaim an interrupted slot when the OS confirms the process is gone. An uncertain check or reused PID can delay release. Closing the local transport cannot confirm whether a remote provider stopped billing.

The worker rechecks account creation identity, session epoch and active-session authorization under the user record lock followed by the active-session store lock. Lorebook management and chat save locks follow in that order. Provider I/O runs outside the locks. A live takeover changes the stored authorization generation. Ordinary release and expiry preserve it. The job ID owns its prepared chat operation. Browser recovery cannot cancel or resolve it. Completed jobs retain a summary and submission fingerprint, with terminal records older than seven days removed on the next admission for that account.

The server queue handles ordinary memory saves, linked group and Narrator copies, eligible catch-up batches, side prompts, trackers, Memory Assistance, Topical Clips, Clip combination, persisted-entry compaction, single-book consolidation and base-memory regeneration. Each submission uses the original chat reference. Ordinary context settings are resolved by key and checked against the admission hash. A batch is admitted atomically and steps wait for their predecessors. A dependent pins its destination after the previous write. The queue allows up to 100 active steps per account.

Generation checkpoints retain parsed results for linked copies, side-prompt sets, consolidation passes and Memory Assistance batches. A side-prompt set saves all reviewed outputs for one destination together, with an attribution index for each output. Review edits use versioned actions. The approval UI debounces changes by 500 ms and flushes pending edits when the dialog closes. Jobs list responses omit drafts and provider settings. A revoked session cannot read or approve a pending draft. The same account can cancel an unstarted operation through a new active session.

Clip jobs use source IDs and hashes. Compaction stamps `STMB_compactionId`, combination stamps `STMB_operationId`, and Topical Clips stamp `STMB_clipJobId`. Regeneration, side prompts and Memory Assistance stamp `STMB_regenerationJobId`, `STMB_sidePromptJobId` and `STMB_assistanceJobId`. These server-generated IDs distinguish a replay from a second write. Consolidation uses the existing batch receipt with the original source fingerprints. Automatic Clip additions and their report share one ordinary-book save.

Queued Topical Clip jobs resolve an existing entry only in update mode. Creation ignores any supplied target UID and requires an unused Clip title. Updates verify the target UID, headline, content hash and disabled state again under the lorebook lock. Generation, approval and save reject a draft if its normalized body is empty. These checks apply to pending jobs without a schema migration.

The tab queue handles legacy credentials, custom and streaming transports, unsupported providers, regex, protected context, unsaved compaction text, linked or non-base regeneration and consolidation with shared roles, group topology or an oversized prompt. An unsupported step keeps its dependent workflow in the tab queue. Jobs show a warning for tab-only work.

Writable chat opens add the partial index `idx_stmb_unresolved` through the existing transactional schema upgrade. Pending work uses this index and individual lookups use the primary key. Deletion rollback still reads historical targets.

World Info reads return an ordinary-book version derived from the persisted JSON. An editor save carrying that version checks it under the lorebook management lock before a full-book replacement. The editor retains a conflicting draft. The version is a response field and is never written into the book.

Duplicate sends a fresh copy without the source version and sets `createOnly` on `/api/worldinfo/edit`. The repository checks the destination and creates the user lorebook under the same management lock. If another worker has already created the destination, the request fails with HTTP 409 and leaves that book intact.

First-book creation uses a `binding` journal record under the lorebook management lock followed by the original chat save lock. The server checks the expected revision and binding, then records the initial empty book with a server-generated `STMB_bindingId` before creation. Recovery verifies the original book and header before updating only the header row. The revision, applied state and acknowledgement commit together. A changed book or binding requires review. No message rows are rewritten.

Successful generated replies emit `MESSAGE_PERSISTED` after persistence and authoritative readback, for both streaming and non-streaming replies. Its third argument carries the chat identity captured before saving; Memory Books ignores notifications whose identity no longer matches the active chat, including navigation during recovery acknowledgement or earlier event listeners. Memory Books queues and flushes generated-reply passive checks only on this event, so an intervening `CHAT_SAVED` cannot flush checks queued by `MESSAGE_RECEIVED` and cause a second evaluation. Greetings, command messages, and extension messages still queue on `MESSAGE_RECEIVED` and flush on `CHAT_SAVED`. Failed saves/readbacks do not emit it; automatic group memories still wait for `GROUP_WRAPPER_FINISHED`. This changes no storage format or transaction boundaries.

SQLite storage version `20260915.1` adds `stmb_operations(operation_id PRIMARY KEY, kind, state, data_json)` through the existing transactional upgrade. It is internal state, separate from editable `chat_metadata.STMemoryBooks` and from the browser job queue. Logical branches/checkpoints copy the header and message prefix into a new database; they do not copy executable operations. Raw database backup/rename retains the journal. Unresolved records are not pruned.

Explicit memory requests may queue while unresolved operation IDs belong to running or queued jobs for the same chat. Unowned operations still require recovery before preparation. This browser check only admits queue preparation; execution retains the server's cross-worker transaction and unresolved-operation checks.

Ordinary Memory Book creation records intent after preflight checks and before generation. The record contains the UUID-bounded source fingerprint (active text, speaker, visibility, active swipe identity, and Narrator cast), its original logical indices, processed-marker baseline, normalized ordinary target references, server-generated attribution, and write receipts. Only the eligible source range is read. Before saving, both source and marker are checked again. A changed source, moved boundary, or explicit marker edit produces a conflict. Successful memory writes carry server-assigned `STMB_operationId`; `started` and planned UID/state hashes are journaled together immediately before each physical write. Recovery compares every target against those hashes, including when a response was lost. A partially saved multi-book operation remains unresolved instead of treating one successful write as completion.

All combined mutations acquire the existing lorebook transaction before the logical-chat lock. The ordinary single/group save endpoints now apply progress before replying, while still holding those locks. Lorebook files and SQLite remain separate durable writes; the journal bridges interruptions between them. Applying progress changes the header and operation state in one SQLite transaction. Visibility changes update only `is_system` on the selected rows; message text, swipes, and identities remain intact. Scene markers clear only if they still match the captured selection. Optional consolidation prompts no longer block further memories once the operation is applied; legacy `ack-effects` remains supported. Existing editor refresh and Memory Assistance job behavior remain in place.

Authenticated `POST /api/stmb/operations` supports status, `prepare`, `cancel-unstarted`, `retry`, `discard`, and `ack-effects`. Responses expose status, safe progress/effect information, and ordinary post-save targets, never journal contents or protected-entry metadata. New memory creation is blocked by unapplied, undiscarded work. Cancellation and pre-write failure cleanup leave a discarded tombstone only when the server proves there is no write intent; delayed saves cannot revive that identity. Older records marked started before validation can be released only when every target has no attributed entries and the journal has no planned writes. Any possible partial write remains pending.

Recovery mutations require a stable `operation_id`. Retry of an unstarted intent records its revalidated range and discarded state in the same transaction using the existing `operation_receipts` table. Lost replies replay the stored result; reuse of the request ID with different parameters is rejected. Discard and legacy effect acknowledgements also record their replies transactionally. Already-applied memory/rollback state prevents duplicate writes even if the worker stops before recording the response receipt. The existing 4,096-receipt retention limit applies; an expired restart receipt cannot authorize regeneration of its discarded operation. Discard retains the current chat/book state; it does not undo partial writes.

New intents capture `stmb_progress_revision`, which changes on explicit processed-marker edits and committed memory/rollback progress, separately from the broader deletion marker. Unrelated appends, edits outside the captured range, and deletions after that range do not alone invalidate memory recovery. Source fingerprints, unchanged logical boundaries, and processed-marker preconditions still apply under the lock; rollback retains its deletion/book checks. Existing intents without the new field retain their conservative marker-revision check. These are additive journal/metadata fields; no table migration is needed.

If navigation happens before dispatch, binding, memory saves and recovery use the original `chatRef` and omit `base_revision` and `save_session_id`. Binding still checks `expectedRevision` and `expectedBinding`. Memory saves still validate the captured source and progress. A detached revision change clears `last_save_session_id`. Binding, saves and new retry receipts return the original chat's `chat_revision` and the durable `operation.id`. The browser leaves the newly opened chat untouched.

While the original chat is open, browser memory saves use the existing acknowledged chat-revision queue. Its synchronous acknowledgement hook mirrors known progress and loaded-message visibility before the next queued save runs, using the normal visibility renderer rather than reloading and replacing the chat. It does not replay old visibility effects when the browser already has that revision, overwrite a newer local scene selection, or adopt an unfamiliar revision over a stale chat view. A save safely completed against an unfamiliar revision remains saved and requests a chat refresh; pending local edits are not silently replaced.

Recovery conflicts retain the `StmbOperationConflict` type and include a content-free `code` distinguishing changed sources or progress, missing operations, unmatched saved entries, ambiguous rollback ownership, unusable Side Prompt snapshots, and edits to Side Prompts or rollback books. The browser also identifies a stale local revision requiring refresh. The recovery UI translates only recognized codes/types into guidance; it does not display raw server error text.

Automatic rollback is opt-in. The selected policy is persisted with the chat. Solo/group message deletion and actual tail truncation (including regeneration preparation) journal deleted UUIDs and the selected actions inside the deletion transaction. No-op truncation creates no rollback. After the successful response, follow-up acquires locks in the standard order; failure cannot turn an already-completed deletion into an error response. Reopening the chat also resumes unresolved work.

Rollback validates ordinary books before mutation, removes affected memories and dependent consolidations, releases surviving sources disabled by a removed parent, updates surviving UUID-backed numeric ranges, and optionally recalculates progress. A per-book before/after hash journal recognizes completed steps after interruption. Unrelated entries are retained. Ambiguous legacy numeric-only ranges, changed markers, edited snapshots, and inaccessible targets remain conflicts for Retry/Discard/Later review.

Normal ordinary Side Prompt writes create server-side v2 snapshots with one prior entry and the exact written-state hash. Restoration requires that hash to match. The retained prior snapshot is reduced to v1 when needed: regeneration still works, but rollback cannot traverse another restoration layer. Existing v1 snapshots remain regeneration-compatible and are not guessed into full-entry rollback snapshots. Protected books retain their existing access and save path; durable operations and automatic rollback described here apply to ordinary user books.

Shared ordinary group/character books use explicit `STMB_memoryRole` (`group` or `character`) alongside canonical IDs and inclusion groups. The group-save transaction shares one physical book object between streams and saves it once. Previous-memory context, consolidation selection, and regeneration separate those streams; summaries and book copies retain role metadata. Legacy distinct-book behavior and STLO metadata are retained. Narrator members still require distinct ordinary books separate from the omniscient book.

Branch/checkpoint rollback copies remap versioned Side Prompt `chatKey` using the source-owned regeneration snapshot (current history metadata has no separate `chatId`). Each copied version, including retained prior-entry snapshots, receives the same identity-derived inclusion group used by normal saves, recomputed for the destination chat. Valid rollback fingerprints are refreshed after remapping; the source book is unchanged. Legacy optional history `chatId`/group labels remain compatible. No schema migration or locking changes are required.

### Consolidation commit recovery

Consolidation targets run from Arc (1) through Cosmogony (17). A new write requires a nonempty set of fingerprinted, managed sources from the immediately preceding tier for each summary. The server checks this under the lorebook lock after receipt reconciliation and before creating entries or disabling originals. A changed-source review cannot approve a different source tier. Legacy summaries identified by their type alone use the same tier names, ignoring case and surrounding spaces, for consolidation, regeneration and copy ownership. These checks require no schema migration.

Queued consolidation keeps the selected entry IDs, then captures source fingerprints from the freshly loaded entries used for generation when the job runs. Queue-time fingerprints are not reused. Changes during generation still conflict at commit; retries of a pending save retain that exact batch and its original fingerprints.

Consolidation batches carry a stable `batchId`. The server checks the caller's current lorebook management access, then reconciles the batch under the existing cross-worker lorebook mutation lock before checking source fingerprints. Internal receipts live at `DATA_ROOT/_stmb/consolidation-commits/<sha256(user,batchId)>.json`; they contain only state and SHA-256 digests of the request/target, pre-save book, and created entries. They are not lorebook fields, exports, or client response data. No source content, keys, bindings, or entry metadata is copied into these receipts.

The receipt is atomically written as `planned` before the atomic lorebook save, then as `saved` afterward. If the save or acknowledgement is interrupted, matching created-entry hashes prove the write completed and permit an acknowledgement without another mutation. A planned write can restart only while the entire book still matches its pre-save digest. Changed/deleted outputs, a changed request under the same batch ID, or an ambiguous intermediate state require review. Unrelated book edits do not prevent acknowledgement when all created entries still match. Saved receipts expire after 30 days plus a five-minute client clock-skew margin, with cleanup at startup and daily thereafter. Cleanup streams the directory and rechecks each old receipt under the shared lorebook mutation lock before deleting it. Planned, malformed, and unknown-state receipts are retained for review. New batches carry a fixed `batchCreatedAt`, preserved in the pending browser checkpoint; the server rejects batches aged 30 days or more (and timestamps more than five minutes in the future) before any mutation. Missing batch IDs are rejected. Legacy timestamp-free batches require an existing receipt; once removed, they cannot recreate a write. New receipts record `savedAt` on the first successful save/reconciliation; replay does not refresh retention. Legacy saved receipts use file modification time. Expired retries use the existing localized consolidation-review conflict. Cleanup failures log only generic messages and retry on the next sweep; no receipt contents or paths are logged.

The existing browser job payload checkpoints the exact pending commit request, acknowledged preview batches, and rejected source IDs. Retry resolves a pending commit before loading sources for generation and excludes already handled sources. Cache entries are invalidated on both commit success and failure. The unaccepted generation/preview queue retains its in-memory lifetime; legacy retries without a checkpoint require review instead of guessing whether a prior save completed.

Accepted ordinary-book batches additionally receive atomic recovery records at `DATA_ROOT/_stmb/consolidation-recovery/<sha256(user)>/<batchId>.json`, under the same cross-worker lorebook lock. These records contain the exact accepted save request, its original batch ID/timestamp, optional originating chat identity and run ID, request/before digests, and recovery state. They are written before the receipt-backed book save and retain accepted summary drafts across browser reloads. Protected-book operations never write payload recovery records; their existing digest-only receipts remain separate. Completed/dismissed recovery records expire after the receipt retention window; unfinished records remain for review.

`POST /api/stmb/consolidation-recovery` supports `list`, `review`, `accept`, `resume`, `complete`, and `dismiss`. Only `list` is read-only for the active-session gate. Every action rechecks current ordinary-book management access; unavailable targets expose only an opaque record ID and an unavailable status. Resume uses the original accepted request through the same authorized commit implementation and cannot regenerate or duplicate an acknowledged batch. Changed/deleted outputs or uncertain saves require review. Dismiss stops further recovery without deleting saved summaries. Post-save editor refresh and optional next-tier prompts are acknowledged separately; chat-specific effects wait until the originating chat is active. Pending Actions in the main Memory Books panel exposes these records alongside the existing memory/rollback review and Jobs view, and startup announces unfinished saves. No chat SQLite schema migration is required.

An ordinary-book source-fingerprint conflict before receipt creation now persists the accepted drafts as `sourceChanged`. Pending Actions offers review of the generated summaries and current sources, followed by explicit acceptance. `review` returns a digest of the request hash and current migrated book; `accept` checks that digest under the shared lorebook lock and rejects deleted sources or changes since review. Acceptance atomically refreshes the source fingerprints and request timestamp/hash in the same batch record, transitions it to `prepared`, and uses the existing receipt-backed commit. Old browser requests cannot overwrite the reviewed request, and a lost response resumes through the same batch ID. The original disable-sources setting is disclosed before acceptance and retained. Protected-book source conflicts do not persist payloads or offer this recovery path.

### Combining Clips

Clip format preferences are saved in STMB module settings. Newly created or replaced Topical and combined Clips record `{ template, title }` in `data.extensions.aikobots.clip_format`; this is entry metadata, not a SQLite schema change. Existing entries require no migration. Ordinary appends reuse recorded formats when the content still matches. Replacement and compaction clear stale format metadata when the final content no longer matches. A body-only `{{CONTENT}}` format accepts any body by design.

Combined Clip requests may include a format and insertion settings. The server validates both and applies them in the same cross-worker lorebook transaction that creates the Clip and optionally disables its sources. Topical Clip and Memory Assistance updates can provide `expectedDisabled`; the server compares it inside that transaction and returns a conflict before writing if activation changed. Legacy Topical Clip jobs without that field cannot silently reactivate a disabled target. Format and placement choices for queued Topical Clip jobs are captured before generation.

Combine Clips accepts ordinary and Topical Clips (including disabled entries) from one ordinary user lorebook. The reviewed draft is saved through `POST /api/stmb/combine-clips`, with explicit `storage: "user"`, a title, draft, selected source snapshots, and a boolean `disableOriginals`. Secure storage and reserved template targets are rejected before reading entries. No chat storage or SQLite schema changes are involved.

The endpoint reloads the book inside `withLorebookManagementTransaction`, using the existing cross-worker filesystem lock and atomic lorebook save. It verifies distinct source UIDs, Clip eligibility, titles, content, primary keywords, ordinary/Topical type, and enabled state, then checks the output title for duplicates. Creation and optional source disabling are committed together; sources are never deleted and unrelated fields remain intact. Keywords are derived from current primary keys; secondary keys are not copied. The new entry has current `topical_clip` version 2 metadata with empty source history and `combined_clips: { version: 1, source_uids, combined_at }` provenance. Existing entries need no migration.

Drafts remain in the popup, without a persistent job or recovery record. A failed save retains the draft for review and requires regeneration before another save. A lost acknowledgement requires reloading and reviewing the book; duplicate-title validation prevents an unchanged request from creating a second output. Source conflicts require reloading and regenerating, with no force-overwrite path.

### Standalone universe directory metadata

Secure and shared-secure index records optionally store `universeInfo`: `nameOverride`, `creatorOverride`, `description`, `audience`, `tags`, `imageUrl`, and `informationUrl`. Missing metadata needs no migration. Only authored values are stored; displayed names and creator credits derive from the current canonical name and owner handles. Name derivation strips `9Z`, `Y-`, or an unambiguous complete `Z-<owner>-` prefix, preserving the original if the result is empty or ambiguous. Blank overrides restore those defaults; neither field changes lorebook identity or ownership.

`POST /api/worldinfo/universe-info` accepts `{ name, info }` for a currently designated standalone universe. It validates bounded plain text, at most 30 tags of 80 characters, and absolute HTTPS URLs without credentials. Owners/admins use the existing secure mutation directory lock across all workers, current permissions, shared checkout requirements, and atomic index writes. Edits, owner changes, and secure/shared conversions preserve metadata; withdrawal retains it but excludes the listing. Demotion removes the secure index record as before.

Admin-only `POST /api/worldinfo/universe-directory` returns a JSON array of effective `name`, `creator`, `description`, `audience`, `tags`, `imageUrl`, and `informationUrl`. Export holds the existing cross-worker mutation lock while reading the available published records, producing a consistent manual snapshot. It never reads lorebook entries. It explicitly allows default creator usernames as listing credit, but excludes internal ownership structures, paths, and all other metadata. Invalid indexes or listing metadata fail closed with a content-free error. Existing names-only discovery and selection APIs remain unchanged. No SQLite/chat storage changes are involved.

### Queued clip utilities

Topical Clip Auto-Accept and Compaction generation use the existing browser job queue, without a storage migration or durable job recovery. Ordinary Topical Clip drafts remain local to their editor. Compaction captures the stored entry UID and content hash before enqueueing; pending unsaved content may be used as generation input but never as the stored-entry baseline. Confirmed replacement submits that original expectedContentHash to the existing update-entry-by-uid endpoint, which compares it under the shared lorebook mutation lock. A content mismatch offers an explicit Overwrite anyway / Cancel confirmation. Only an affirmative overwrite retries without the content hash; the server still validates access and entry existence under the same shared lock. Missing entries and access failures never offer an overwrite or recreate an entry. Queue completion for Compaction means the draft is ready, not that replacement was saved. Protected lorebooks are excluded from these queued client utilities.


### Memory Books chat defaults

Memory Books profiles carry a stable `profileKey` in user settings (settings version 9). Existing profiles receive keys during normalization and the migrated settings are saved. Editing, renaming and exporting preserve identity; importing a duplicate key assigns the imported profile a new key. Chat bindings never store array indexes.

`chat_metadata.STMemoryBooks` optionally contains `memoryProfileKey`, `consolidationPromptKey`, and `consolidationProfileKey`. An absent field inherits the user’s global default. An explicit empty `consolidationProfileKey` uses the chat’s effective Memory Books profile instead of the global consolidation override. The existing `sidePromptAfterMemorySetKey` keeps its inheritance and individually-enabled semantics, including separate solo/group defaults. Missing profile or prompt references remain stored and visibly fall back to the applicable defaults.

These selections use the existing revision-checked metadata-only mutation, including its cross-worker transaction and operation receipts; they do not update message rows or swipe identities. Global settings retain the existing settings/personas transaction and shared filesystem lock. “Make global default” first acknowledges the settings save, then removes the originating chat’s override. These are separate storage transactions: if the second step fails or the chat changes, the override is retained and the partial result is shown. Other chats are never rewritten. There is no database schema migration.

Generation dialogs retain per-run selections. Queued Memory Books and Side Prompt work captures its effective profile; later chat/default changes do not reselect that profile. Specialized consolidation prompts and independent clip/compaction profile settings retain their existing behavior.

### ePub chapter metadata

The ePub exporter reads the selected chat's persisted logical messages and uses stable message UUIDs to resolve attached Memory Book chapter boundaries. The ordinary-lorebook chapter metadata read uses the existing cross-worker lorebook management transaction to exclude races with secure storage promotion. Secure and ambiguously shadowed lorebooks are rejected before their content is read. No chat storage or identity mutations are made by ePub generation.
