# Aikobots v6: Generation Recovery, Memory Books, and Account Statistics

Aikobots 6.0.0 builds on the bundled frontend, SQLite chat identities, and detached generation jobs documented in [Code Provenance v5](Code%20Provenance%20v5.md). This report covers the v6 branch through `eb7fe19f0` (December 7, 2026).

## Principal changes

* **Simpler generation code:** consolidate text generation around chat completions and remove obsolete text-completion UI, settings modules, and associated code. Supporting image, speech, and embedding integrations remain separate.
* **Leaner dependencies:** reduce the Jimp dependency footprint while retaining the image operations the application uses.
* **More reliable persistence:** refine Memory Books pending actions, queued consolidation source validation, and rollback handling; keep lorebook editor initialization read-only.
* **Retained partial replies:** save useful streamed text after terminal generation errors, including unfinished sentences. When reasoning stripping leaves no answer, display a localized explanation. Existing chat/swipe validation remains authoritative.
* **Small workflow improvements:** add memory reminders and a lorebook entry compaction shortcut, expose additional provider parameters across connections, clarify lorebook ordering labels, and maintain supported UI translations.
* **Standalone universes:** let owners publish the names of secure or shared secure lorebooks for global opt-in without exposing entries. Selection and World Info Locks refresh the name catalog, and server-side resolution blocks withdrawn selections for ordinary users.
* **Memory Books Clip workflows:** queue Topical Clip generation and entry compaction, and add reviewed Combine Clips generation for ordinary user Memory Books. Clip formats and insertion settings can be chosen for new Topical and combined entries; combined saves can disable their source Clips under the shared lorebook transaction.
* **Chat and provider refinements:** add chat-management sorting by last message time, name, size, or message count; expose Gemini service tier and Claude cache controls; and default Memory Books profiles to skipping provider caching unless explicitly configured otherwise.

## Generation admission and recovery

For server-prepared chat generation, the browser flushes pending writes before admission. The server checks the chat revision and final message UUID under the shared chat lock. If the admission response is lost, the browser retries with the original job ID and revision. A durable cancellation record lets Stop take effect even if another worker receives the delayed admission. After a stream disconnects, the browser resumes from the last complete event and acknowledges recovery after the reply is saved. Users can inspect their own generation slots and cancel an individual job from Account Actions. [Generation storage and recovery](readme/sqlite.md)

Google API mode and Gemini service tier are now connection-profile settings. Google Interactions is stateless by default. Opting into stateful mode allows Google to retain the conversation, including secure lorebook material present in the prompt. For eligible text turns, Aikobots stores an opaque provider interaction ID, keyed digests and expiry in a separate shared SQLite database. An edit or swipe that changes the history prefix causes a fresh full-prompt request. Google AI Studio also supports bounded HTTP 503 retries within the original generation slot, with progress available after reconnect. [Google conversation storage](readme/sqlite.md#optional-google-stateful-conversations)

## Memory Books and lorebook workflows

Chats can override the global Memory Books profile, consolidation prompt and consolidation profile. Queued jobs retain the profile selected at preparation. Automatic memory checks for generated replies run after the saved reply is read back and belongs to the active chat. Distinct Side Prompt set items can queue independently even when they share a template, and copied histories receive inclusion groups scoped to the destination chat. Topical Clips use scene markers and the processed-message boundary to suggest a range, with a separate opt-in for hidden messages. [Memory Books chat defaults](readme/sqlite.md#memory-books-chat-defaults) and [Topical Clip workflows](readme/stmb-clips.md)

Owners can add directory descriptions, creator credits, tags and links to standalone universes. Admins can export a manual JSON snapshot of published listings. The export reads only directory metadata, and the ordinary selection catalog still returns names only. The floating Active World Info panel can open a visible entry in its editor and optionally remember collapsed book groups. [Directory and editor controls](readme/layout.md)

## Account Statistics and Aikobots Wrapped

Account Actions can generate statistics for all retained history or an inclusive date range. A background worker reads SQLite chats through read-only snapshots and streams legacy JSONL. The report distinguishes individual and group activity and counts a saved message version once per scope when its identity, selected text and speaker match. A shared SQLite lease coordinates scans across workers and a failed refresh preserves the account’s last successful report. [Account statistics storage](readme/sqlite.md#account-statistics)

The dashboard and Wrapped use the same report. Wrapped selects slides deterministically for the chosen scope and offers a downloadable PNG poster with identity options in the preview. Changing scope reuses the report without rescanning chats. [Wrapped presentation checks](tests/account-stats-presentation.node.test.js)

## Attribution and continuity

Maintained and integrated by Aiko Hanasaki. These changes refine the existing Aikobots implementation; inherited SillyTavern code and the Memory Books, WorldInfoInfo, LorebookOrdering, and World Info Locks integrations retain the attribution recorded in [Code Provenance overall](Code%20Provenance%20overall.md).

The AGPL-3.0 license, third-party notices, and generated bundle license notices continue to apply. v6 does not reset chat storage or reattribute inherited code.
