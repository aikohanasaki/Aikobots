# Aikobots Changes from Base SillyTavern

Aikobots is a fork of SillyTavern. Portions of the codebase remain derived from upstream SillyTavern and are governed by the same AGPL-3.0 license terms.

This document summarizes major Aikobots-specific additions, integrations, and behavioral changes from the upstream SillyTavern base. It is intended as a provenance and orientation guide, not a complete line-by-line changelog.

Release-specific architecture is recorded in [Code Provenance v3](Code%20Provenance%20v3.md), [Code Provenance v4](Code%20Provenance%20v4.md), [Code Provenance v5](Code%20Provenance%20v5.md), and [Code Provenance v6](Code%20Provenance%20v6.md).

## Attribution

Aikobots is maintained by Aiko Hanasaki.

Upstream SillyTavern work remains credited to the SillyTavern project and its contributors. Third-party extensions and forked work are credited in the relevant extension repositories and in the main Aikobots License and Credits section.

Some Aikobots implementation work may have involved AI-assisted coding tools under Aiko’s direction, review, testing, and integration. The feature design, requirements, integration decisions, testing, documentation, and release decisions are part of the Aikobots project work.

## Major Aikobots-Specific Systems

### 1. Memory Books / STMB

Aikobots adds Memory Books workflows for long-running roleplay and structured memory management. This includes Aikobots-specific prompt behavior, memory organization patterns, and supporting UI/workflow conventions.

Current code includes STMB scene capture, memory generation, summary/consolidation tiers, Topical Clips, SidePrompts, tracker/scoreboard-style side prompt behavior, queued Memory Books jobs, processed-message boundary controls, catch-up commands for long chats, profile-specific provider settings, and lorebook order defaults for auto-created memory books. Later v5 work adds message-range-aware Memory Assistance suggestions, background Topical Clip generation and auto-accept, stricter dependent-job serialization, raw provider-error display in the job UI, and locale-matched AI Reference Manual downloads. v6 adds queued Topical Clip and compaction jobs, reviewed Combine Clips generation, per-workflow Clip formatting and placement, and transactional saving that can disable combined source Clips.

v6 also adds per-chat profile and consolidation defaults. Queued work keeps its selected profile, and automatic memory checks for generated replies wait for authoritative chat readback. Topical Clips have their own hidden-message option. Side Prompt history follows the copied chat when branching or creating a checkpoint. [Memory Books chat defaults](readme/sqlite.md#memory-books-chat-defaults)

### 2. Lorebook Ordering / STLO

Aikobots adds lorebook ordering and budgeting workflows intended to give users more control over how lorebook entries are selected, ordered, and presented to the model.

Current code exposes native lorebook ordering settings with priority, order, group-chat behavior, per-lorebook budgets, fixed and percentage budget modes, random subset behavior, and entry-level overrides. Server-side world-info scanning applies these ordering and budget settings during prompt assembly.

### 3. Secure and Admin-Managed Lorebooks

Aikobots adds secure lorebook behavior, admin-managed lorebook workflows, permission-sensitive UI behavior, and handling for pushed/shared lorebooks.

This includes Aikobots-specific concepts such as admin/user visibility rules, protected lorebook flows, and conventions for separating user-facing lorebooks from hidden or system-managed lorebooks.

Current code separates user, secure, and shared secure lorebook storage, supports owner lists and checkout state for shared secure lorebooks, and preserves hidden lorebook bindings/templates through rename and migration paths.

### 4. Lorebook Naming Conventions

Aikobots uses distinctive naming conventions for hidden/system-managed lorebooks.

* `9Z` is used for admin world/global lorebook handling.
* `9ZZ` is used for admin character-specific lorebook handling.
* `Z-` is used for non-admin lorebook handling.

These conventions are part of Aikobots’ hidden lorebook, privacy, and integration behavior.

### 5. WorldInfoInfo Integration and Hidden Lorebook Behavior

Aikobots integrates with forked WorldInfoInfo behavior to support Aikobots-specific hidden lorebook workflows.

WorldInfoInfo was originally created by Len Anderson. Aikobots’ fork/integration preserves upstream attribution and documents Aikobots-specific changes separately.

Current code also stores effective hidden lorebook bindings in server-side registries and resolves global and character-specific hidden lorebooks without relying only on user-visible lorebook selection.

### 5a. World Info Locks / Presets

Aikobots integrates the World Info Locks preset bar as core client code. The implementation is derived from SillyTavern-WorldInfoPresets by Len Anderson and the WorldInfoLocks fork by Aiko Hanasaki. It preserves the legacy `extension_settings.worldInfoPresets` and `chat_metadata.worldInfoPresetLock` formats for compatibility while loading independently of the extension subsystem.

Core preset activation manages only ordinary user lorebooks. Secure and hidden selections remain active and are excluded from preset exports, logs, and bundled lorebook data.

v6 permits secure and shared secure lorebook owners to publish names for standalone universe selection. The public catalog exposes names only; entry access remains server-side. Withdrawn selections are refreshed in the client and blocked during server-side global resolution for ordinary users.

Owners can also describe a published universe in directory metadata. Admins can download a manual JSON snapshot containing listing fields such as creator credit, tags and links. The exporter reads the secure indexes without opening lorebook entries. [Standalone universe directory metadata](readme/sqlite.md#standalone-universe-directory-metadata)

### 6. Character Protection and Admin Push Workflows

Aikobots adds character protection behavior and admin push workflows for distributing or managing characters and related lorebook data.

These systems are designed for hosted/community environments where admins may need to distribute content while preserving user boundaries and protected metadata.

Current code includes shared character storage, owner metadata, checkout/force-checkout behavior, direct admin push, user submission queues, admin distribution review, whitelist/global/global-with-blacklist modes, per-user repush opt-out, and distribution policies that preserve owner and blacklist state.

### 7. Chat Handling and Long-Chat Performance Work

Aikobots includes changes intended to improve long-chat handling, beginning with split-tail/chunked loading and continuing through SQLite-backed range reads and incremental mutations.

The initial move from JSONL/split-tail behavior to SQLite-backed chat storage includes substantial retrieval and migration work by LeRobber, who should be credited as a major developer for that feature area.

Repository history confirms LeRobber authored key early SQLite retrieval and migration commits. Subsequent branch history shows substantial integration, migration, locking, STMB compatibility, native SQLite conversion, transactional mutation, and bugfix work by Aiko Hanasaki around the same chat-storage area.

New chat paths default to `.sqlite`. Legacy `.jsonl` remains a migration or import input, v2's split-tail runtime storage remains unsupported, chat imports/exports include SQLite, and migration tooling verifies SQLite integrity and logical equivalence before retiring legacy JSONL sources.

The current chat system uses native SQLite through `better-sqlite3`, bounded SQL reads, WAL-backed transactions, durable message and swipe UUIDs, revision checks, idempotent operation receipts, active-session checks, application-level coordination locks, STMB sparse range resolution, WAL-consistent raw export, message cloning, and prompt snapshot invalidation for affected cloned messages. v5.1 also treats foreground generation as a persistence barrier, keeps pristine greetings client-only until qualifying activity occurs, and reads completed generation mutations back as canonical SQLite rows before releasing the send cycle.

### 8. Layout and UI Systems

Aikobots includes custom layout and interface work, including additional visual modes, UI refinements, and Aikobots-specific workflow controls.

Examples include custom layout modules, top information display behavior, and roleplay-oriented interface changes.

Current code includes a modular layout system with built-in layouts, a layout variable contract, custom CSS upload, layout asset upload with image conversion/storage limits, and route-level validation that rejects unsafe filenames, unsafe CSS markers, and arbitrary remote asset URLs. v5.1 adds an accessible, horizontally scrollable patron chat workspace to the existing Top Chat Bar without creating another chat runtime.

### 9. Session and Safety Guards

Aikobots includes session-handling and write-safety behavior intended to reduce accidental overwrites, stale writes, and multi-tab conflicts.

This includes single-tab/session-lock concepts and related frontend/backend coordination.

Current code implements active-session leases with claim, take-over, heartbeat, verify, and release endpoints, plus middleware that attaches active-session operations to protected requests. Chat writes combine this with revision checks and save locks. Administrative session reset rotates a persisted session epoch, removes the shared active-tab lease, and cancels the target user's in-flight protected operations across workers without mutating chat storage.

### 10. Provider, Token, and Prompt Workflow Changes

Aikobots includes provider registry work, token dry-run behavior, redacted prompt inspection/support workflows, and related utilities used to improve reliability and transparency for generation setup.

Current code includes character token dry-run metadata, redacted itemized prompt display, server-side prompt inspection snapshots, prompt snapshot maintenance, connection profiles, and provider-specific prompt conversion/dispatch paths. Prompt inspection responses are sanitized before they are returned to the client. Compatible ordinary SQLite chat generation can now send a content-restricted preparation envelope so the owning worker reads the revision-checked chat, resolves secure lorebooks only in memory, assembles the prompt server-side, and dispatches the provider request without returning protected inputs to the browser. JSONL compatibility and generation paths that require client-only interceptors retain the direct route.

v6 consolidates text generation around chat completions. Google connections can opt into provider-held conversation history through the Interactions API. This allows Google to retain prompt content, including any secure lorebook material sent with the request. Stateless operation remains the default. Aikobots keeps only the continuation ID, keyed digests and expiry in its shared continuation database. Google AI Studio 503 retries use the existing generation slot. [Google conversation storage](readme/sqlite.md#optional-google-stateful-conversations)

### 11. Multi-User Hosted Architecture

Aikobots is a multi-user fork designed for hosted/community deployments. The project README explicitly describes Aikobots as a multi-user fork built around chat completion APIs and notes that it does not include support for legacy text generation APIs.

Current code includes user/admin endpoints, public/private user routes, admin-gated extension installation controls, character and lorebook ownership metadata, shared asset repositories, and hosted-environment safeguards around concurrent writes. User-record mutations now use per-handle cross-worker locks, and the account model includes an administratively managed patron capability used by the detached-generation scheduler and chat workspace.

### 12. Character Sharing, Ownership, and Submissions

Aikobots adds shared character workflows beyond simple local character cards. This includes owner lists, shared-character indexes, checkout state, force checkout for admins, owner management, submission review queues, direct admin distribution, and repush blacklist handling.

These features are distinct from ordinary character import/export because they are designed to preserve creator attribution, hosted-community ownership, and user opt-out boundaries while still allowing admins to distribute or update shared characters.

### 13. Shared Secure Lorebooks and Checkout Workflows

Aikobots extends secure lorebooks with shared secure storage, owner metadata, checkout/check-in state, force checkout for admins, and owner-management controls.

This is separate from normal user lorebook selection: shared secure lorebooks live in dedicated secure storage and can participate in hidden/system-managed lorebook flows while preserving edit permissions.

### 14. Server-Side Prompt Assembly and Inspection

Aikobots moves important prompt assembly and inspection behavior server-side so hosted deployments can reason about what was sent without exposing secure lorebook internals through ordinary client state.

Current code includes server-side world-info scan reporting, prompt itemization, redacted prompt text, prompt inspection snapshots scoped to generation, and sanitization before returning snapshot data to the client.

### 15. Native SQLite Chat Storage and Migration Tooling

Aikobots v3 introduced SQLite chat files through `sql.js` while preserving the historical whole-file persistence model. Aikobots v4 replaces that engine with native SQLite through `better-sqlite3`: ordinary reads are bounded SQL reads, ordinary writes use transactions, WAL state is handled during lifecycle operations, and complete database serialization is reserved for explicit raw export.

The migration tool supports legacy JSONL migration, verifies `PRAGMA integrity_check`, compares ordered structured records back to the source plan, and rejects unsafe partial split-tail inputs instead of silently producing ambiguous chat data.

### 16. Extension and Plugin Policy Changes

Aikobots includes server-side extension runtime plumbing and policy checks for hosted environments. Third-party extension installation can be admin-restricted, and server-side extension hooks support generation interceptors, prompt providers, and macro providers.

This supports an integrated Aikobots deployment model while keeping extension behavior behind explicit policy boundaries. The bundled v5 browser does not discover or execute third-party client extensions; existing files and server endpoints remain only for recovery or a future deliberate migration. Core built-ins use a compiled registry and one conditional asynchronous bundle.

### 17. Transactional Chat Identity and Mutation Model

Aikobots v4 adds explicit direct and group SQLite mutations for message append, insert, update, move, delete, truncate, clone, metadata, visibility, and related operations. Durable message and swipe UUIDs identify the intended records independently of loaded array positions.

Explicit mutations pair revision validation with transaction-scoped operation receipts so a retried request can be acknowledged without being applied twice. Receipt payloads contain safe fingerprints and acknowledgements rather than chat or secure lorebook content. Compatibility full-chat and loaded-range paths remain transitional and are not treated as the target architecture.

### 18. Server-Managed and Group Memory Books

Aikobots v4 moves more STMB persistence through server endpoints that reuse lorebook storage selection, checkout validation, active-session checks, and repository transactions. This includes scene capture, memory and summary writes, entry operations, group prompts, and canonical group-memory copies across configured participant lorebooks with rollback handling for partial write failures.

### 19. Recent Chats, Character Catalog, and Saved Lorebook Sorting

Aikobots v4 adds Recent Chats using explicit SQLite activity metadata with a legacy timestamp fallback. v6 adds chat-management sorting by last message time, name, size, or message count. The character Catalog is backed by the server-managed published-character index and safe retrieval routes.

Lorebook sort order can now be saved per lorebook through a normalized client/server path, while temporary search sorting remains a UI-only mode.

### 20. Browser and Repository Test Harness

Aikobots v4 adds an initial Selenium harness contributed by LeRobber. Its first scenarios cover chat creation and rename, edit cancellation, import/export round trips, long-chat swipe behavior, and connection-profile setup.

v5.1 adds a pinned, offline-capable repository test contract around Node.js 24.18.0 and npm 12.0.1. It separates `node:test` and Jest suites, validates the environment and install-script policy with a read-only doctor, checks committed frontend reproducibility, runs a self-contained Chromium smoke test, and expands the explicit Selenium scenarios with dirty new-chat persistence and send/edit-cycle coverage.

The v6 test setup uses Node.js 24.22.1 and npm 12.0.1. [Repository testing guide](readme/testing.md)

### 21. Committed Frontend Production Bundles

Aikobots v5 compiles the browser sources into deterministic, source-map-free artifacts committed under `public/dist`. Ordered classic scripts, the Webpack runtime, shared vendor code, the main application, the eager 28-module STMB graph, static CSS, and one conditional built-ins chunk replace roughly 200 or more startup source requests with 10 application JavaScript/CSS requests.

Production, Docker, and PM2 workers serve those artifacts directly and do not compile frontend code at startup. Build validation checks artifact hashes, request and compressed-size budgets, built-in registry count, STMB chunk isolation, embedded templates, retained dynamic layout styles, and exclusion of third-party client extensions.

### 22. Detached Generation Jobs and Fair Scheduling

Aikobots v5.1 stores detached generation state, safe scheduling metadata, recovery routes, and replayable response events in a separate WAL-mode SQLite database under shared `DATA_ROOT`. Admission is idempotent and authenticated; client-supplied user handles are not trusted. Prompts, provider request bodies, credentials, secure lorebook entries, bindings, keys, and hidden metadata remain in the owning worker's memory rather than durable job metadata.

The scheduler coordinates all PM2 workers with transactional global, per-user, and queue limits. Reserved first-generation slots protect users without running work, secondary jobs age into general-pool priority, standard accounts receive one running generation, and patrons/admins may use the configured higher concurrency. Cancellation is durable, stale ownership releases capacity safely, and graceful shutdown drains work already owned by that worker.

In v6, admission of server-prepared chat jobs checks the saved revision and tail message under the shared chat lock. Retries reuse the original job identity, stream recovery resumes from the last complete event, and cancellation can reach another worker before admission. **My Generation Jobs** lets users inspect their occupied slots and cancel a job. [Generation transport recovery](readme/sqlite.md#generation-transport-recovery)

### 23. Resumable Patron Chat Workspace

The v5.1 patron workspace reuses the existing Top Chat Bar and authoritative direct/group chat loader. Once generation admission is durable, a user can park delivery, open another chat, and later resume the recorded job. Selecting a tab discards only the unsaved browser placeholder and loads the authoritative chat before replay and revision-checked commit.

Session tab records are content-free identities and labels, not alternate chat storage. They expose accessible queued/running, completed, and failed states; closing active work requires confirmation. Standard users see the feature entry locked, while patrons and admins can use the configured multi-generation capacity.

### 24. Safe Data Maid Lorebook Cleanup

Data Maid now supports multi-select deletion and can identify ordinary user lorebooks with no known durable references. The scan covers settings, personas, characters, chats, groups, STMB configuration, side prompts, World Info presets, hidden bindings, and hidden templates.

Before deletion, the server repeats the scan and validates every selected target inside the cross-worker lorebook-management transaction. Any changed or unreadable source causes a typed conflict instead of a partial deletion. Secure, shared-secure, reserved, and other ineligible lorebooks are excluded from candidates.

### 25. Supported Localization

Aikobots maintains German, French, Japanese, Portuguese, and Russian UI locales. The localization audit checks tagged UI coverage for those five non-English locales and intentionally ignores other locale files. The German, French, Japanese, and Portuguese Memory Assistance translations retain their specific provenance from the referenced SillyTavern-MemoryBooks commit; later Russian Aikobots UI coverage is separate integration work.

### 26. Model-Aware World Info Scanning

Aikobots preserves the model-aware World Info behavior originally developed by Aiko Hanasaki as the standalone `SillyTavern-ModelInjection` extension. The original extension obtained the selected model through SillyTavern's `/model` command and registered a hidden, scan-only `/inject` value so lorebook keywords such as `MODEL=gpt-5` could activate model-specific entries without placing that marker in the final model prompt.

After integration into Aikobots, the feature initially retained the extension lifecycle: a browser generation event refreshed a stable `core-model-tag` injection, and the generic `/inject` command also persisted that value in chat metadata. The persistence supported extension-era `/listinjects` diagnostics but was not required for World Info matching.

The current v5.1 implementation removes the integrated Model Injection client module, slash-command pipeline, generation event hook, and metadata write. Core server prompt assembly now derives `MODEL=<model ID>` from the model frozen for that generation request and adds it directly as a request-scoped World Info scan input. It remains hidden from assembled model messages, is never written to chat storage, and overrides any legacy persisted `core-model-tag` value in memory so stale metadata cannot select the wrong model-specific lorebook entry.

### 27. Core Toast History

Aikobots v5.1 adds a frontend-only notification history inspired by the observable behavior of Len Anderson's `SillyTavern-ToastHistory`. The referenced repository did not include a license file when this feature was implemented. No source from that repository was copied, adapted, bundled, or used as licensed input; the Aikobots core implementation was written independently against the existing Toastr, popup, localization, and slash-command interfaces. The external project is credited as the behavioral reference.

History and exact-match suppressions exist only in the current browser tab. Stored records are capped at 200 and contain only notification severity, plain-text title and message, and timestamp; options, DOM nodes, and callbacks are not retained. The feature does not suppress live toasts, persist or transmit notification content, or replay historical actions.

### 28. Account Statistics and Aikobots Wrapped

v6 adds an account dashboard for individual, group and combined chat activity over a selected date range or all retained history. A background scan reads SQLite and legacy JSONL chats, and a shared lease coordinates report generation across workers. The latest successful report feeds both the dashboard and Wrapped, which selects a reproducible slide sequence for the chosen scope and offers a downloadable PNG poster. [Account statistics storage](readme/sqlite.md#account-statistics) and [Wrapped presentation checks](tests/account-stats-presentation.node.test.js)

## Forked or Integrated Third-Party Work

Aikobots credits upstream and third-party work where used. Relevant examples include:

* SillyTavern, the upstream project.
* WorldInfoInfo by Len Anderson.
* WorldInfoPresets by Len Anderson.
* Chat Top Bar / Top Info Bar by Cohee1207.
* Silence Player by Cohee1207. [Aikobots credits](readme.md#license-and-credits)
* Favorites Carousel by subzero5544.
* SillyTavern-ModelInjection by Aiko Hanasaki, subsequently integrated and refactored into request-scoped core World Info scanning.
* SillyTavern-ToastHistory by Len Anderson as a behavioral reference for an independently written core feature; its source was not incorporated.
* Other credited extensions, UI components, or features listed in the main README License and Credits section.

Where Aikobots forks or modifies third-party extensions, the relevant extension repository should identify the upstream project and summarize Aikobots-specific changes.

## Reuse and Attribution Request

Aikobots is open-source software under AGPL-3.0-compatible terms inherited from SillyTavern.

Forking and reuse are allowed under the license. However, when redistributing or presenting work derived from Aikobots-specific systems, please preserve the provenance trail and credit Aikobots/Aiko where relevant. 

Suggested attribution wording:

> Portions of this work are derived from Aikobots by Aiko Hanasaki.

For Memory Books-derived work:

> Portions of this work are derived from SillyTavern-MemoryBooks by Aiko Hanasaki.

The core Memory Assistance and message-sourced Topical Clip integration tracks SillyTavern-MemoryBooks commit `52520c76e1a1c9ad820d37c0960e4608467ff2f6`; its supported German, French, Japanese, and Portuguese translations are preserved from that reference.

For WorldInfoInfo-derived work:

> SillyTavern-WorldInfoInfo originally by Len Anderson, with additional features and Aikobots-specific hidden-lorebook work by Aiko Hanasaki.

For WorldInfoPresets/WorldInfoLocks-derived work:

> SillyTavern-WorldInfoPresets originally by Len Anderson, forked as WorldInfoLocks with additional features by Aiko Hanasaki.

For Model Injection-derived work:

> Model-aware World Info scanning is derived from SillyTavern-ModelInjection by Aiko Hanasaki and is now maintained as request-scoped Aikobots core prompt-assembly behavior.

## Notes on Scope

This document is not a full diff against upstream SillyTavern. It highlights major Aikobots-specific systems and conventions so contributors, fork maintainers, and users can understand what was added or changed by Aikobots.
