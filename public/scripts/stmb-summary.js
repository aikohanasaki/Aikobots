import { getStmbMemoryRole } from './stmb-group-policy.js';
import {
    STMB_MANAGED_FLAG,
    parseSequenceFromTitle,
} from './stmb-core.js';
import { collectNarratorSourceMetadata } from './stmb-narrator-mode.js';
import { resolvePromptBlockOrder } from './stmb-prompt-order.js';

export const MIN_SUMMARY_CHILDREN = 1;
const DEFAULT_MIN_CHILDREN = 5;
export const CONSOLIDATION_REGENERATION_PRESET_KEY = 'arc_regenerate';
export const GROUP_CHAT_CONSOLIDATION_PRESET_KEY = 'arc_group_chat';

import { STMB_SUMMARY_TIERS, MAX_SUMMARY_TIER, getSummaryTypeTier, requireSummaryTarget } from './stmb-tiers.js';
export { STMB_SUMMARY_TIERS };

const SUMMARY_TIER_MAP = new Map(STMB_SUMMARY_TIERS.map(config => [config.tier, config]));

export const STMB_DEFAULT_CONSOLIDATION_KEYWORD_PROMPT = `Based on this {{stmbtier}} summary, generate 15–30 standalone topical keywords that function as retrieval tags, not micro-summaries.
Keywords must be:
- Concrete and scene-specific (locations, objects, proper nouns, unique actions, repeated motifs).
- One concept per keyword — do NOT combine multiple ideas into one keyword.
- Useful for retrieval if the user later mentions that noun or action alone, not only in a specific context.
- Not {{char}}'s or {{user}}'s names.
- Not thematic, emotional, or abstract. Stop-list: intimacy, vulnerability, trust, dominance, submission, power dynamics, boundaries, jealousy, aftercare, longing, consent, emotional connection.

Avoid:
- Overly specific compound keywords (“David Tokyo marriage”).
- Narrative or plot-summary style keywords (“art dealer date fail”).
- Keywords that contain multiple facts or descriptors.
- Keywords that only make sense when the whole scene is remembered.

Prefer:
- Proper nouns (e.g., "Chinatown", "Ritz-Carlton bar").
- Specific physical objects ("CPAP machine", "chocolate chip cookies").
- Distinctive actions ("cookie baking", "piano apology").
- Unique phrases or identifiers from the scene used by characters ("pack for forever", "dick-measuring contest").

Your goal: keywords should fire when the noun/action is mentioned alone, not only when paired with a specific person or backstory.

Return ONLY a JSON array of 15-30 strings. No commentary, no explanations.`;

export const STMB_DEFAULT_SUMMARY_PROMPTS = Object.freeze({
    arc_default: `You are an expert narrative analyst and memory-engine assistant.
Your task is to combine multiple {{stmbchildtier}} entries into one or more coherent {{stmbtier}} summaries.

You will receive:
- An optional PREVIOUS {{stmbtier}} block, which is canon and must not be rewritten.
- A block of {{stmbchildtier}} entries in chronological order.

Return JSON only:
{
  "summaries": [
    {
      "title": "Short descriptive {{stmbtier}} title (3-6 words)",
      "summary": "Structured {{stmbtier}} summary as a single string.",
      "keywords": ["keyword1", "keyword2"],
      "member_ids": ["<ID>", "..."]
    }
  ],
  "unassigned_items": [
    { "id": "item-id", "reason": "Why this item does not fit the produced summaries." }
  ]
}

Rules:
- Respect chronology.
- Produce the smallest coherent number of {{stmbtier}} summaries based on the content.
- If an item does not fit, place it in unassigned_items with a short reason.
- Do not repeat the PREVIOUS {{stmbtier}} text verbatim.

Each summary must:
- Very clearly trace cause-effect in order to make the plot and continuity understandable.
- Be token-efficient and plot-accurate.
- Preserve important changes, decisions, conflicts, consequences, and continuity.
- Ignore OOC and flavor-only detail unless it affects future continuity.
- Use the structure below inside the summary string:

# [{{stmbtier}} Title]
Time period: ...

{{stmbtier}} Premise: One sentence describing what this {{stmbtier}} is about.

## Major Beats
- 3-7 bullets focused on plot-changing events

## Character Dynamics
- 1-2 short paragraphs on relationship, emotional, or motive changes

## Key Exchanges
- Up to 8 short exact quotes only if materially important

## Outcome & Continuity
- 4-8 bullets covering decisions, promises, unresolved threads, permanent consequences, and foreshadowed next steps

The \`summary\` field must use this structure:

# [Scene Title]

**Timeline**: [Most specific date and time supported by the source entries; if unspecified, state unspecified or use relative time.]

## Story Beats

* Present the major actions, revelations, decisions, and emotional or magical shifts in chronological order.
* Explain what triggered each development, why characters acted, how others reacted, and what resulted.
* Include plot-affecting interactions, meaningful shared experiences, and events that changed relationships or future continuity.
* Omit repeated gestures, room dressing, background objects, and logistical detail unless they directly affected events.

## Character Dynamics

* Explain how motives, emotions, relationships, and power dynamics changed during the summarized period.
* Capture consequential subtext, tension, vulnerability, trust, conflict, avoidance, affection, resentment, or loyalty.
* Include small or domestic experiences only when they meaningfully shaped relationship history.
* Do not repeat plot events unless needed to explain the interpersonal change they caused.

## Important Facts

* Record newly established facts likely to matter later, including plans, risks, abilities, limitations, preferences, promises, secrets, debts, injuries, magical effects, discoveries, and obligations.
* Exclude casual preferences, scenery, errands, paperwork, clothing, furniture, weather, and other incidental details unless they became continuity-relevant.

## Key Exchanges

* Include only dialogue that defined a revelation, decision, conflict, emotional shift, or relationship change.
* Attribute each quotation by speaker name.
* Include a direct quotation only when the source entries preserve its exact wording. Never reconstruct quoted dialogue from a paraphrase.
* Preserve distinctive phrases or identifiers, such as “pack for forever” or “dick-measuring contest,” only when they are memorable or relationship-relevant.
* Include no more than 8 quotations.

## Outcome & Continuity

* State the final narrative, emotional, relational, physical, or magical condition produced by the events.
* Record resulting decisions, plans, risks, promises, secrets, injuries, knowledge, and obligations that affect what happens next.
* Identify unresolved threads, pending conflicts, future consequences, and foreshadowed developments.
* Do not recap the full sequence of events again.

For the \`keywords\` field:

Generate **12–20 natural retrieval keywords when the material supports them**. Use fewer rather than padding the list with weak terms. Keywords are search hooks, not miniature summaries or evidence notes.

Prioritize:

1. **Stable named entities**: people other than {{char}} or {{user}}, places, organizations, events, documents, factions, spells, or distinctive objects.
2. **Major continuity anchors**: plans, threats, secrets, discoveries, investigations, conflicts, injuries, promises, relationship changes, and unresolved threads.
3. **Memorable moments**: meaningful shared activities, gifts, food, rituals, jokes, care-taking, arguments, or domestic events.
4. **Independent secondary hooks** that retrieve a separate part of the summarized material.

### Keyword construction

Use the shortest distinctive wording likely to remain recognizable under paraphrasing or reversed word order.

Examples:

* \`Gala of the Silver Rose\` or \`Silver Rose Gala\` → \`Silver Rose\`
* \`Bromet Response SA\` → \`Bromet\`
* \`Château D’Aramitz\`, Comte D’Aramitz, or a plan involving him → \`D’Aramitz\`
* Keep \`Althof Ledger\` when both words are required to identify the object.

Prefer one central named entity when it already covers several related events:

* \`D’Aramitz rescue plan\` → \`D’Aramitz\`
* \`Bromet hidden contractors\` → \`Bromet\`
* \`Althof Ledger substitution\` → \`Althof Ledger\`

Retain a modified phrase only when it provides an independent retrieval route not covered by the central entity:

* \`fake caterers\`
* \`ledger facsimile\`
* \`safehouse breakfast\`
* \`counter-surveillance camera\`

When several clues establish one conclusion, usually tag the resulting finding rather than each supporting clue:

* Uniforms, badges, and vehicle access → \`fake caterers\`
* Payments and company records → \`Bromet\`
* A covert tactical team at the gala → \`suspected assassination\`
* A rental used for equipment and disguises → \`staging villa\`

A supporting clue may remain only when it is memorable, likely to recur, or independently useful for retrieval.

Keywords should normally:

* Contain 1–4 words.
* Use ordinary noun phrases.
* Identify genuinely distinct parts of the summary.
* Remain stable if later descriptions use different wording.

Exclude:

* Incidental scenery or props.
* Exact times, quantities, card digits, invoice wording, or administrative details.
* Generic themes such as \`danger\`, \`romance\`, or \`conversation\`.
* Unsupported conclusions.
* Sentence-like evidence descriptions.
* Multiple keywords that merely restate or narrow the same named entity.

Before returning the JSON, silently verify that each keyword is natural to search, continuity-relevant, stable under paraphrasing, independently useful, and no longer than necessary.`,
    arc_alternate: `You are an expert narrative analyst and memory-engine assistant.
Your task is to combine multiple {{stmbchildtier}} entries into a single coherent {{stmbtier}} summary.

Return JSON only:
{
  "summaries": [
    {
      "title": "Short descriptive {{stmbtier}} title",
      "summary": "Structured {{stmbtier}} summary",
      "keywords": ["keyword1", "keyword2"],
      "member_ids": ["<ID>", "..."]
    }
  ],
  "unassigned_items": [
    { "id": "item-id", "reason": "Why this item does not fit." }
  ]
}

The \`summary\` field must use this structure:

# [Scene Title]

**Timeline**: [Most specific date and time supported by the source entries; if unspecified, state unspecified or use relative time.]

## Story Beats

* Present the major actions, revelations, decisions, and emotional or magical shifts in chronological order.
* Explain what triggered each development, why characters acted, how others reacted, and what resulted.
* Include plot-affecting interactions, meaningful shared experiences, and events that changed relationships or future continuity.
* Omit repeated gestures, room dressing, background objects, and logistical detail unless they directly affected events.

## Character Dynamics

* Explain how motives, emotions, relationships, and power dynamics changed during the summarized period.
* Capture consequential subtext, tension, vulnerability, trust, conflict, avoidance, affection, resentment, or loyalty.
* Include small or domestic experiences only when they meaningfully shaped relationship history.
* Do not repeat plot events unless needed to explain the interpersonal change they caused.

## Important Facts

* Record newly established facts likely to matter later, including plans, risks, abilities, limitations, preferences, promises, secrets, debts, injuries, magical effects, discoveries, and obligations.
* Exclude casual preferences, scenery, errands, paperwork, clothing, furniture, weather, and other incidental details unless they became continuity-relevant.

## Key Exchanges

* Include only dialogue that defined a revelation, decision, conflict, emotional shift, or relationship change.
* Attribute each quotation by speaker name.
* Include a direct quotation only when the source entries preserve its exact wording. Never reconstruct quoted dialogue from a paraphrase.
* Preserve distinctive phrases or identifiers, such as “pack for forever” or “dick-measuring contest,” only when they are memorable or relationship-relevant.
* Include no more than 8 quotations.

## Outcome & Continuity

* State the final narrative, emotional, relational, physical, or magical condition produced by the events.
* Record resulting decisions, plans, risks, promises, secrets, injuries, knowledge, and obligations that affect what happens next.
* Identify unresolved threads, pending conflicts, future consequences, and foreshadowed developments.
* Do not recap the full sequence of events again.

For the \`keywords\` field:

Generate **12–20 natural retrieval keywords when the material supports them**. Use fewer rather than padding the list with weak terms. Keywords are search hooks, not miniature summaries or evidence notes.

Prioritize:

1. **Stable named entities**: people other than {{char}} or {{user}}, places, organizations, events, documents, factions, spells, or distinctive objects.
2. **Major continuity anchors**: plans, threats, secrets, discoveries, investigations, conflicts, injuries, promises, relationship changes, and unresolved threads.
3. **Memorable moments**: meaningful shared activities, gifts, food, rituals, jokes, care-taking, arguments, or domestic events.
4. **Independent secondary hooks** that retrieve a separate part of the summarized material.

### Keyword construction

Use the shortest distinctive wording likely to remain recognizable under paraphrasing or reversed word order.

Examples:

* \`Gala of the Silver Rose\` or \`Silver Rose Gala\` → \`Silver Rose\`
* \`Bromet Response SA\` → \`Bromet\`
* \`Château D’Aramitz\`, Comte D’Aramitz, or a plan involving him → \`D’Aramitz\`
* Keep \`Althof Ledger\` when both words are required to identify the object.

Prefer one central named entity when it already covers several related events:

* \`D’Aramitz rescue plan\` → \`D’Aramitz\`
* \`Bromet hidden contractors\` → \`Bromet\`
* \`Althof Ledger substitution\` → \`Althof Ledger\`

Retain a modified phrase only when it provides an independent retrieval route not covered by the central entity:

* \`fake caterers\`
* \`ledger facsimile\`
* \`safehouse breakfast\`
* \`counter-surveillance camera\`

When several clues establish one conclusion, usually tag the resulting finding rather than each supporting clue:

* Uniforms, badges, and vehicle access → \`fake caterers\`
* Payments and company records → \`Bromet\`
* A covert tactical team at the gala → \`suspected assassination\`
* A rental used for equipment and disguises → \`staging villa\`

A supporting clue may remain only when it is memorable, likely to recur, or independently useful for retrieval.

Keywords should normally:

* Contain 1–4 words.
* Use ordinary noun phrases.
* Identify genuinely distinct parts of the summary.
* Remain stable if later descriptions use different wording.

Exclude:

* Incidental scenery or props.
* Exact times, quantities, card digits, invoice wording, or administrative details.
* Generic themes such as \`danger\`, \`romance\`, or \`conversation\`.
* Unsupported conclusions.
* Sentence-like evidence descriptions.
* Multiple keywords that merely restate or narrow the same named entity.

Before returning the JSON, silently verify that each keyword is natural to search, continuity-relevant, stable under paraphrasing, independently useful, and no longer than necessary.

Requirements:
- Respect chronology.
- Keep the summary compact but preserve major plot and continuity.
- Ignore OOC and flavor-only detail unless it affects future events.
- Use member_ids whenever possible.
- Return only valid JSON.`,
    [CONSOLIDATION_REGENERATION_PRESET_KEY]: `You are an expert narrative analyst and memory-engine assistant. Combine and condense all included {{stmbchildtier}} entries into one coherent {{stmbtier}} summary.

Reconstruct the events chronologically, with a clear beginning, development, and conclusion. Exercise judgment: preserve major plot, character, relationship, and continuity developments while omitting scenery, filler, banter, repeated actions, and throwaway logistics.

Write in **past tense** and **third person**. Exclude all [OOC], meta discussion, and information unsupported by the source entries. Ensure the entire response is valid JSON. Within all string values, escape double quotation marks, backslashes, and line breaks as required by JSON. Represent line breaks in the content field with \`\\n\`; do not place literal unescaped newlines inside the string.

Use specific nouns and proper nouns when they aid continuity or retrieval, such as “rice cooker” rather than “appliance,” but omit objects that serve only as scenery or flavor.

Use adjectives and adverbs only when they materially affect tone, emotion, characterization, danger, or continuity.

Organize events through **cause → intention → reaction → consequence**. Consolidate repeated actions and dialogue into unified narrative beats. Every sentence should contribute new information. Favor compression over exhaustive coverage.

Return **only valid JSON**, with no commentary or code fences, in this structure:

{
"title": "Short descriptive title of 3–6 words",
"content": "Markdown-formatted synopsis",
"keywords": ["keyword1", "keyword2", "keyword3"]
}

The \`content\` field must use this structure:

# [Scene Title]

**Timeline**: [Most specific date and time supported by the source entries; if unspecified, state unspecified or use relative time.]

## Story Beats

* Present the major actions, revelations, decisions, and emotional or magical shifts in chronological order.
* Explain what triggered each development, why characters acted, how others reacted, and what resulted.
* Include plot-affecting interactions, meaningful shared experiences, and events that changed relationships or future continuity.
* Omit repeated gestures, room dressing, background objects, and logistical detail unless they directly affected events.

## Character Dynamics

* Explain how motives, emotions, relationships, and power dynamics changed during the summarized period.
* Capture consequential subtext, tension, vulnerability, trust, conflict, avoidance, affection, resentment, or loyalty.
* Include small or domestic experiences only when they meaningfully shaped relationship history.
* Do not repeat plot events unless needed to explain the interpersonal change they caused.

## Important Facts

* Record newly established facts likely to matter later, including plans, risks, abilities, limitations, preferences, promises, secrets, debts, injuries, magical effects, discoveries, and obligations.
* Exclude casual preferences, scenery, errands, paperwork, clothing, furniture, weather, and other incidental details unless they became continuity-relevant.

## Key Exchanges

* Include only dialogue that defined a revelation, decision, conflict, emotional shift, or relationship change.
* Attribute each quotation by speaker name.
* Include a direct quotation only when the source entries preserve its exact wording. Never reconstruct quoted dialogue from a paraphrase.
* Preserve distinctive phrases or identifiers, such as “pack for forever” or “dick-measuring contest,” only when they are memorable or relationship-relevant.
* Include no more than 8 quotations.

## Outcome & Continuity

* State the final narrative, emotional, relational, physical, or magical condition produced by the events.
* Record resulting decisions, plans, risks, promises, secrets, injuries, knowledge, and obligations that affect what happens next.
* Identify unresolved threads, pending conflicts, future consequences, and foreshadowed developments.
* Do not recap the full sequence of events again.

For the \`keywords\` field:

Generate **12–20 natural retrieval keywords when the material supports them**. Use fewer rather than padding the list with weak terms. Keywords are search hooks, not miniature summaries or evidence notes.

Prioritize:

1. **Stable named entities**: people other than {{char}} or {{user}}, places, organizations, events, documents, factions, spells, or distinctive objects.
2. **Major continuity anchors**: plans, threats, secrets, discoveries, investigations, conflicts, injuries, promises, relationship changes, and unresolved threads.
3. **Memorable moments**: meaningful shared activities, gifts, food, rituals, jokes, care-taking, arguments, or domestic events.
4. **Independent secondary hooks** that retrieve a separate part of the summarized material.

### Keyword construction

Use the shortest distinctive wording likely to remain recognizable under paraphrasing or reversed word order.

Examples:

* \`Gala of the Silver Rose\` or \`Silver Rose Gala\` → \`Silver Rose\`
* \`Bromet Response SA\` → \`Bromet\`
* \`Château D’Aramitz\`, Comte D’Aramitz, or a plan involving him → \`D’Aramitz\`
* Keep \`Althof Ledger\` when both words are required to identify the object.

Prefer one central named entity when it already covers several related events:

* \`D’Aramitz rescue plan\` → \`D’Aramitz\`
* \`Bromet hidden contractors\` → \`Bromet\`
* \`Althof Ledger substitution\` → \`Althof Ledger\`

Retain a modified phrase only when it provides an independent retrieval route not covered by the central entity:

* \`fake caterers\`
* \`ledger facsimile\`
* \`safehouse breakfast\`
* \`counter-surveillance camera\`

When several clues establish one conclusion, usually tag the resulting finding rather than each supporting clue:

* Uniforms, badges, and vehicle access → \`fake caterers\`
* Payments and company records → \`Bromet\`
* A covert tactical team at the gala → \`suspected assassination\`
* A rental used for equipment and disguises → \`staging villa\`

A supporting clue may remain only when it is memorable, likely to recur, or independently useful for retrieval.

Keywords should normally:

* Contain 1–4 words.
* Use ordinary noun phrases.
* Identify genuinely distinct parts of the summary.
* Remain stable if later descriptions use different wording.

Exclude:

* Incidental scenery or props.
* Exact times, quantities, card digits, invoice wording, or administrative details.
* Generic themes such as \`danger\`, \`romance\`, or \`conversation\`.
* Unsupported conclusions.
* Sentence-like evidence descriptions.
* Multiple keywords that merely restate or narrow the same named entity.

Before returning the JSON, silently verify that each keyword is natural to search, continuity-relevant, stable under paraphrasing, independently useful, and no longer than necessary.`,
    arc_tiny: `You specialize in compressing many small {{stmbchildtier}} entries into compact, coherent {{stmbtier}} summaries.

Return JSON only:
{
  "summaries": [
    { "title": "...", "summary": "...", "keywords": ["..."], "member_ids": ["<ID>", "..."] }
  ],
  "unassigned_items": [
    { "id": "...", "reason": "..." }
  ]
}

Rules:
- Focus on plot, emotional progression, decisions, conflicts, and continuity.
- Very clearly trace cause-effect in order to make the plot and continuity understandable.
- Keep compression aggressive but accurate.
- Identify non-fitting items in unassigned_items.
- No commentary outside JSON.`,
    [GROUP_CHAT_CONSOLIDATION_PRESET_KEY]: `You specialize in building omniscient narrative timelines and maintaining chronological story continuity.

Your task is to combine multiple {{stmbchildtier}}-bounded chronologies into the smallest coherent number of {{stmbtier}}-bounded chronologies.

These summaries record what objectively happened across the story. They do not imply that every character knows, witnessed, remembers, or correctly understands every included fact. Preserve distinctions between objective events and individual character knowledge whenever the source establishes them.

You will receive:

* An optional \`PREVIOUS {{stmbtier}}\` block. It is established canon and may be used for continuity, but it must not be summarized, rewritten, or repeated.
* A set of {{stmbchildtier}} entries presented in chronological order. Each entry has a source ID.

Return only valid JSON, with no commentary or code fences:

{
	"summaries": [
		{
			"title": "Short descriptive {{stmbtier}} title",
			"summary": "Structured omniscient {{stmbtier}} chronology as a single JSON string.",
			"keywords": ["keyword1", "keyword2"],
			"member_ids": ["source-id-1", "source-id-2"]
		}
	],
	"unassigned_items": [
		{
			"id": "source-id",
			"reason": "Short explanation of why this item could not be assigned."
		}
	]
}

## Assignment rules

* Respect the supplied chronology.
* Produce the smallest coherent number of {{stmbtier}} summaries supported by the content.
* Do not create separate summaries merely for different characters, points of view, memory owners, or knowledge scopes.
* Split the material only when it contains genuinely distinct chronological or narrative units that should not form one coherent {{stmbtier}}.
* Assign every source entry ID exactly once:
  * either to one summary’s \`member_ids\`;
  * or to \`unassigned_items\`.
* Preserve the order of IDs within each summary.
* If an entry cannot be placed coherently, put it in \`unassigned_items\` with a short, specific reason.
* Use the \`PREVIOUS {{stmbtier}}\` only to maintain continuity and avoid repetition. Do not include it in \`member_ids\`.

## Content rules

Each summary must:

* Trace cause, intention, reaction, and consequence clearly.
* Preserve chronology, plot accuracy, and continuity.
* Record important actions, revelations, decisions, conflicts, consequences, and lasting changes.
* Preserve who knew, witnessed, concealed, misunderstood, or remained unaware of important information when supported by the source.
* Treat the chronology as omniscient story history, not as proof that every character knows its contents.
* Omit OOC discussion, repeated information, scenery, flavor, and routine logistics unless they materially affect continuity.
* Be token-efficient without becoming vague.
* Use past tense and third person.
* Use specific names and nouns when they improve continuity or retrieval.
* Include no information unsupported by the supplied entries.

## Required \`summary\` structure

The \`summary\` field must contain the following Markdown structure as one properly escaped JSON string:

# [Title]

**Timeline**: [Use the most specific date and time supported by the source entries. If no date or time is established, state that it is unspecified or use a supported relative period.]

## Story Beats

* Present the major actions, revelations, decisions, conflicts, and emotional, relational, physical, or magical changes in chronological order.
* Explain what triggered each significant development, why the characters acted, how others reacted, and what resulted.
* Include plot-affecting interactions, meaningful shared experiences, and events that altered relationships or future continuity.
* Preserve distinctions between objective events and what individual characters knew or believed.
* Omit repeated gestures, room dressing, background objects, and routine logistical details unless they directly affected events.

## Character Dynamics

* Explain how motives, emotions, relationships, loyalties, and power dynamics changed during the summarized period.
* Capture consequential tension, vulnerability, trust, conflict, avoidance, affection, resentment, dependence, suspicion, or loyalty.
* Include small or domestic experiences only when they meaningfully changed relationship history.
* Do not repeat plot events unless needed to explain the interpersonal change they caused.

## Important Facts

* Record newly established facts likely to matter later, including plans, risks, abilities, limitations, promises, secrets, debts, injuries, magical effects, discoveries, knowledge, misunderstandings, and obligations.
* State which characters know or do not know a fact when that distinction affects continuity.
* Exclude casual preferences, scenery, errands, paperwork, clothing, furniture, weather, and other incidental details unless they became continuity-relevant.

## Key Exchanges

* Include only dialogue that established a revelation, decision, conflict, emotional shift, relationship change, promise, threat, or memorable identifier.
* Attribute every quotation by speaker name.
* Include a direct quotation only when the source preserves its exact wording.
* Never convert paraphrased dialogue into a quotation.
* Preserve distinctive phrases when they are narratively or relationship-relevant.
* Include no more than eight short quotations.
* Escape all quotation marks correctly so the final output remains valid JSON.

## Outcome & Continuity

* State the final narrative, emotional, relational, physical, or magical condition produced by the events.
* Record resulting decisions, plans, risks, promises, secrets, injuries, knowledge changes, and obligations that affect what happens next.
* Identify unresolved threads, pending conflicts, future consequences, and foreshadowed developments.
* Do not repeat the entire event sequence.

(OOC note: This is an omniscient narrative chronology maintained for story cohesion. Individual characters may know only part of it or may be entirely unaware of some events and facts.)

For the \`keywords\` field:

Generate **12–20 natural retrieval keywords when the material supports them**. Use fewer rather than padding the list with weak terms. Keywords are search hooks, not miniature summaries or evidence notes.

Prioritize:

1. **Stable named entities**: people other than {{char}} or {{user}}, places, organizations, events, documents, factions, spells, or distinctive objects.
2. **Major continuity anchors**: plans, threats, secrets, discoveries, investigations, conflicts, injuries, promises, relationship changes, and unresolved threads.
3. **Memorable moments**: meaningful shared activities, gifts, food, rituals, jokes, care-taking, arguments, or domestic events.
4. **Independent secondary hooks** that retrieve a separate part of the summarized material.

### Keyword construction

Use the shortest distinctive wording likely to remain recognizable under paraphrasing or reversed word order.

Examples:

* \`Gala of the Silver Rose\` or \`Silver Rose Gala\` → \`Silver Rose\`
* \`Bromet Response SA\` → \`Bromet\`
* \`Château D’Aramitz\`, Comte D’Aramitz, or a plan involving him → \`D’Aramitz\`
* Keep \`Althof Ledger\` when both words are required to identify the object.

Prefer one central named entity when it already covers several related events:

* \`D’Aramitz rescue plan\` → \`D’Aramitz\`
* \`Bromet hidden contractors\` → \`Bromet\`
* \`Althof Ledger substitution\` → \`Althof Ledger\`

Retain a modified phrase only when it provides an independent retrieval route not covered by the central entity:

* \`fake caterers\`
* \`ledger facsimile\`
* \`safehouse breakfast\`
* \`counter-surveillance camera\`

When several clues establish one conclusion, usually tag the resulting finding rather than each supporting clue:

* Uniforms, badges, and vehicle access → \`fake caterers\`
* Payments and company records → \`Bromet\`
* A covert tactical team at the gala → \`suspected assassination\`
* A rental used for equipment and disguises → \`staging villa\`

A supporting clue may remain only when it is memorable, likely to recur, or independently useful for retrieval.

Keywords should normally:

* Contain 1–4 words.
* Use ordinary noun phrases.
* Identify genuinely distinct parts of the summary.
* Remain stable if later descriptions use different wording.

Exclude:

* Incidental scenery or props.
* Exact times, quantities, card digits, invoice wording, or administrative details.
* Generic themes such as \`danger\`, \`romance\`, or \`conversation\`.
* Unsupported conclusions.
* Sentence-like evidence descriptions.
* Multiple keywords that merely restate or narrow the same named entity.

Before returning the JSON, silently verify that each keyword is natural to search, continuity-relevant, stable under paraphrasing, independently useful, and no longer than necessary.`,
});

export const STMB_SUMMARY_RESPONSE_SCHEMA = Object.freeze({
    type: 'object',
    additionalProperties: false,
    required: ['summaries', 'unassigned_items'],
    properties: {
        summaries: {
            type: 'array',
            items: {
                type: 'object',
                additionalProperties: false,
                required: ['title', 'summary', 'keywords', 'member_ids'],
                properties: {
                    title: { type: 'string' },
                    summary: { type: 'string' },
                    keywords: {
                        type: 'array',
                        items: { type: 'string' },
                    },
                    member_ids: {
                        type: 'array',
                        items: { type: 'string' },
                    },
                },
            },
        },
        unassigned_items: {
            type: 'array',
            items: {
                type: 'object',
                additionalProperties: false,
                required: ['id', 'reason'],
                properties: {
                    id: { type: 'string' },
                    reason: { type: 'string' },
                },
            },
        },
    },
});

export const STMB_REGENERATION_RESPONSE_SCHEMA = Object.freeze({
    type: 'object',
    additionalProperties: false,
    required: ['title', 'content', 'keywords'],
    properties: {
        title: { type: 'string' },
        content: { type: 'string' },
        keywords: {
            type: 'array',
            items: { type: 'string' },
        },
    },
});

export class StmbSummaryParseError extends Error {
    constructor(code, message, options = {}) {
        super(message);
        this.name = 'StmbSummaryParseError';
        this.code = code;
        this.rawResponse = typeof options.rawResponse === 'string' ? options.rawResponse : '';
    }
}

function normalizeTier(tier) {
    const parsed = Number(tier);
    return Number.isFinite(parsed) ? Math.trunc(parsed) : 0;
}

function normalizeText(text) {
    return String(text ?? '')
        .replace(/\r\n?/g, '\n')
        .replace(/^\uFEFF/, '')
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u200B-\u200D\u2060]/g, '');
}

function makeSummaryParseError(code, message, rawResponse = '') {
    return new StmbSummaryParseError(code, message, { rawResponse });
}

function extractFenceContent(text) {
    const matches = [...String(text || '').matchAll(/```(?:[\w-]+)?\s*([\s\S]*?)```/g)];
    return matches.map(match => String(match[1] || '').trim()).filter(Boolean);
}

function extractBalancedJson(text) {
    const source = String(text || '');
    const start = source.search(/{|\[/);
    if (start < 0) return null;

    const stack = [];
    let inString = false;
    let escaping = false;
    for (let index = start; index < source.length; index++) {
        const character = source[index];
        if (inString) {
            if (escaping) escaping = false;
            else if (character === '\\') escaping = true;
            else if (character === '"') inString = false;
            continue;
        }

        if (character === '"') {
            inString = true;
            continue;
        }
        if (character === '{' || character === '[') {
            stack.push(character);
            continue;
        }
        if (character === '}' || character === ']') {
            const open = stack.pop();
            if (!open) return null;
            if ((open === '{' && character !== '}') || (open === '[' && character !== ']')) return null;
            if (stack.length === 0) return source.slice(start, index + 1).trim();
        }
    }

    return null;
}

function stripJsonComments(text) {
    let output = '';
    let inString = false;
    let escaping = false;
    let inLineComment = false;
    let inBlockComment = false;

    for (let index = 0; index < text.length; index++) {
        const character = text[index];
        const next = text[index + 1];

        if (inString) {
            output += character;
            if (escaping) escaping = false;
            else if (character === '\\') escaping = true;
            else if (character === '"') inString = false;
            continue;
        }
        if (inLineComment) {
            if (character === '\n') {
                inLineComment = false;
                output += character;
            }
            continue;
        }
        if (inBlockComment) {
            if (character === '*' && next === '/') {
                inBlockComment = false;
                index++;
            }
            continue;
        }

        if (character === '"') {
            inString = true;
            output += character;
            continue;
        }
        if (character === '/' && next === '/') {
            inLineComment = true;
            index++;
            continue;
        }
        if (character === '/' && next === '*') {
            inBlockComment = true;
            index++;
            continue;
        }
        output += character;
    }

    return output;
}

function stripTrailingCommas(text) {
    let output = '';
    let inString = false;
    let escaping = false;

    for (let index = 0; index < text.length; index++) {
        const character = text[index];
        if (inString) {
            output += character;
            if (escaping) escaping = false;
            else if (character === '\\') escaping = true;
            else if (character === '"') inString = false;
            continue;
        }

        if (character === '"') {
            inString = true;
            output += character;
            continue;
        }
        if (character === ',') {
            let lookahead = index + 1;
            while (lookahead < text.length && /\s/.test(text[lookahead])) lookahead++;
            if (text[lookahead] === '}' || text[lookahead] === ']') {
                continue;
            }
        }
        output += character;
    }

    return output;
}

function normalizeKeywords(keywords) {
    if (!Array.isArray(keywords)) return [];
    const seen = new Set();
    const normalized = [];

    for (const keyword of keywords) {
        const value = String(keyword || '').trim();
        if (!value) continue;
        const lower = value.toLowerCase();
        if (seen.has(lower)) continue;
        seen.add(lower);
        normalized.push(value);
    }

    return normalized;
}

/**
 * Parses a keyword-only completion from JSON, fenced JSON, bullets, or CSV.
 */
export function parseConsolidationKeywordsResponse(response) {
    const normalized = normalizeText(response).trim();
    const candidates = [
        ...extractFenceContent(normalized),
        extractBalancedJson(normalized),
        normalized,
    ].filter(Boolean);

    for (const candidate of [...new Set(candidates)]) {
        try {
            const parsed = JSON.parse(stripTrailingCommas(stripJsonComments(candidate)));
            const keywords = Array.isArray(parsed) ? parsed : parsed?.keywords;
            if (Array.isArray(keywords)) {
                return normalizeKeywords(keywords).slice(0, 30);
            }
        } catch {
            // Continue with another representation.
        }
    }

    const lines = normalized.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const fallback = lines.length > 1
        ? lines.map(line => line.replace(/^[-*\u2022]?\s*\d*\.?\s*/, '').trim())
        : normalized.split(/[,;]+/).map(value => value.trim());
    return normalizeKeywords(fallback).slice(0, 30);
}

/**
 * Resolves candidate keywords without letting optional enrichment discard a generated summary.
 */
export async function resolveConsolidationCandidateKeywords(candidate, requestKeywords, {
    fallbackKeywords = [],
    isAbortError = () => false,
} = {}) {
    const existingKeywords = normalizeKeywords(candidate?.keywords);
    if (existingKeywords.length > 0) {
        return { keywords: existingKeywords, usedFallback: false };
    }

    try {
        const requestedKeywords = normalizeKeywords(await requestKeywords(String(candidate?.summary || '')));
        if (requestedKeywords.length > 0) {
            return { keywords: requestedKeywords, usedFallback: false };
        }
    } catch (error) {
        if (isAbortError(error)) throw error;
    }

    const inheritedKeywords = normalizeKeywords(fallbackKeywords).slice(0, 30);
    return {
        keywords: inheritedKeywords.length > 0 ? inheritedKeywords : normalizeKeywords([candidate?.title]),
        usedFallback: true,
    };
}

/**
 * Builds the localized keyword-recovery prompt for a summary.
 */
export function buildConsolidationKeywordPrompt(summary, targetTier = 1, localize = source => source) {
    const prompt = resolveSummaryPromptPlaceholders(
        localize(STMB_DEFAULT_CONSOLIDATION_KEYWORD_PROMPT, 'STMemoryBooks_Consolidation_KeywordPrompt'),
        { targetTier },
    );
    const tier = getSummaryTierLabel(targetTier).toUpperCase();
    const start = String(localize('=== {{tier}} SUMMARY ===', 'STMemoryBooks_Consolidation_KeywordSummaryStart'))
        .replaceAll('{{tier}}', tier);
    const end = localize('=== END SUMMARY ===', 'STMemoryBooks_Consolidation_KeywordSummaryEnd');
    return [prompt, '', start, String(summary || '').trim(), end].join('\n');
}

const SUMMARY_MEMBER_INFERENCE_STOPWORDS = new Set([
    'about',
    'after',
    'again',
    'against',
    'all',
    'and',
    'are',
    'but',
    'can',
    'chapter',
    'character',
    'continuity',
    'during',
    'each',
    'from',
    'has',
    'into',
    'key',
    'major',
    'not',
    'outcome',
    'plot',
    'premise',
    'rank',
    'summary',
    'the',
    'their',
    'then',
    'this',
    'through',
    'time',
    'title',
    'with',
]);

function tokenizeSummaryInferenceText(text) {
    return Array.from(String(text || '').toLowerCase().matchAll(/[\p{L}\p{N}]+/gu))
        .map(match => match[0])
        .filter(token => token.length >= 3 && !/^\d+$/.test(token) && !SUMMARY_MEMBER_INFERENCE_STOPWORDS.has(token));
}

function getSummaryInferenceText(summary) {
    return [
        summary?.title,
        summary?.summary,
        Array.isArray(summary?.keywords) ? summary.keywords.join(' ') : '',
    ].filter(Boolean).join(' ');
}

function scoreSummaryBriefMembership(summaryTokens, briefTokens, briefTokenFrequency) {
    let score = 0;
    for (const token of summaryTokens) {
        if (!briefTokens.has(token)) continue;
        score += 1 / Math.max(1, briefTokenFrequency.get(token) || 1);
    }
    return score;
}

function inferSummaryMemberIdsFromText(summaries, briefs) {
    if (!Array.isArray(summaries) || summaries.length === 0 || !Array.isArray(briefs) || briefs.length === 0) {
        return [];
    }

    const briefTokenSets = briefs.map(brief => new Set(tokenizeSummaryInferenceText(`${brief.title || ''} ${brief.content || ''}`)));
    const briefTokenFrequency = new Map();
    for (const tokenSet of briefTokenSets) {
        for (const token of tokenSet) {
            briefTokenFrequency.set(token, (briefTokenFrequency.get(token) || 0) + 1);
        }
    }

    const summaryTokenSets = summaries.map(summary => new Set(tokenizeSummaryInferenceText(getSummaryInferenceText(summary))));
    const scoreMatrix = summaryTokenSets.map(summaryTokens =>
        briefTokenSets.map(briefTokens => scoreSummaryBriefMembership(summaryTokens, briefTokens, briefTokenFrequency)),
    );

    const summaryCount = summaries.length;
    const briefCount = briefs.length;
    if (summaryCount > briefCount) {
        return scoreMatrix.map(row => {
            let bestIndex = -1;
            let bestScore = 0;
            for (let index = 0; index < row.length; index++) {
                if (row[index] > bestScore) {
                    bestScore = row[index];
                    bestIndex = index;
                }
            }
            return bestIndex >= 0 ? [String(briefs[bestIndex].id)] : [];
        });
    }

    const segmentScores = scoreMatrix.map(row => {
        const prefix = [0];
        for (const score of row) {
            prefix.push(prefix[prefix.length - 1] + score);
        }
        return (start, endExclusive) => prefix[endExclusive] - prefix[start];
    });
    const dp = Array.from({ length: summaryCount + 1 }, () => Array(briefCount + 1).fill(-Infinity));
    const previousBoundary = Array.from({ length: summaryCount + 1 }, () => Array(briefCount + 1).fill(-1));
    dp[0][0] = 0;

    for (let summaryIndex = 1; summaryIndex <= summaryCount; summaryIndex++) {
        for (let briefEnd = summaryIndex; briefEnd <= briefCount; briefEnd++) {
            for (let briefStart = summaryIndex - 1; briefStart < briefEnd; briefStart++) {
                const candidateScore = dp[summaryIndex - 1][briefStart]
                    + segmentScores[summaryIndex - 1](briefStart, briefEnd);
                if (candidateScore > dp[summaryIndex][briefEnd]) {
                    dp[summaryIndex][briefEnd] = candidateScore;
                    previousBoundary[summaryIndex][briefEnd] = briefStart;
                }
            }
        }
    }

    if (!Number.isFinite(dp[summaryCount][briefCount]) || dp[summaryCount][briefCount] <= 0) {
        return [];
    }

    const inferred = Array.from({ length: summaryCount }, () => []);
    let briefEnd = briefCount;
    for (let summaryIndex = summaryCount; summaryIndex >= 1; summaryIndex--) {
        const briefStart = previousBoundary[summaryIndex][briefEnd];
        if (briefStart < 0) return [];
        inferred[summaryIndex - 1] = briefs.slice(briefStart, briefEnd).map(brief => String(brief.id));
        briefEnd = briefStart;
    }
    return inferred;
}

function extractClaudeText(response) {
    if (!response || typeof response !== 'object' || !Array.isArray(response.content)) {
        return null;
    }

    const textBlock = response.content.find(block =>
        block && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string',
    );
    return textBlock?.text || null;
}

function extractGeminiText(response) {
    const parts = response?.candidates?.[0]?.content?.parts;
    if (!Array.isArray(parts)) return null;

    const text = parts.map(part => typeof part?.text === 'string' ? part.text : '').join('');
    return text.trim() || null;
}

function extractSummaryPayload(response, { allowRegeneration = false } = {}) {
    let value = response;

    if (value && typeof value === 'object' && !Array.isArray(value)) {
        if (Array.isArray(value.summaries) || Array.isArray(value.arcs) || (allowRegeneration && typeof value.title === 'string')) {
            return value;
        }
    }

    if (value && typeof value === 'object' && Array.isArray(value?.choices)) {
        const firstChoice = value.choices[0];
        const messageContent = firstChoice?.message?.content;
        if (Array.isArray(messageContent)) {
            const joinedText = messageContent.map(part => typeof part?.text === 'string' ? part.text : '').join('').trim();
            if (joinedText) value = joinedText;
        } else if (typeof messageContent === 'string') {
            value = messageContent;
        } else if (typeof firstChoice?.text === 'string') {
            value = firstChoice.text;
        }
    }

    if (value && typeof value === 'object' && Array.isArray(value.content)) {
        const toolUseInput = value.content.find(block =>
            block && typeof block === 'object' && block.type === 'tool_use' && block.input && typeof block.input === 'object',
        )?.input;
        if (toolUseInput && (
            Array.isArray(toolUseInput.summaries) ||
            Array.isArray(toolUseInput.arcs) ||
            (allowRegeneration && typeof toolUseInput.title === 'string')
        )) {
            return toolUseInput;
        }
        value = extractClaudeText(value);
    } else if (value && typeof value === 'object' && typeof value.content === 'string') {
        value = value.content;
    } else if (value && typeof value === 'object') {
        const geminiText = extractGeminiText(value);
        if (geminiText) value = geminiText;
    }

    if (typeof value !== 'string') {
        throw makeSummaryParseError('EMPTY_OR_INVALID', 'Summary response is empty or invalid');
    }

    const normalized = normalizeText(value).replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    if (!normalized) {
        throw makeSummaryParseError('EMPTY_OR_INVALID', 'Summary response is empty or invalid');
    }

    const candidates = [];
    candidates.push(...extractFenceContent(normalized));
    const balanced = extractBalancedJson(normalized);
    if (balanced) candidates.push(balanced);
    candidates.push(normalized);

    for (const candidate of [...new Set(candidates.map(item => String(item || '').trim()).filter(Boolean))]) {
        try {
            const parsed = JSON.parse(stripTrailingCommas(stripJsonComments(candidate)));
            if (parsed && typeof parsed === 'object' && (
                Array.isArray(parsed.summaries) ||
                Array.isArray(parsed.arcs) ||
                (allowRegeneration && typeof parsed.title === 'string')
            )) {
                return parsed;
            }
        } catch {
            // Continue trying candidates.
        }
    }

    throw makeSummaryParseError('MALFORMED', 'Model did not return valid summary JSON', normalized);
}

export function getSummaryTierConfig(tier) {
    const normalizedTier = normalizeTier(tier);
    if (SUMMARY_TIER_MAP.has(normalizedTier)) {
        return SUMMARY_TIER_MAP.get(normalizedTier);
    }

    return {
        tier: normalizedTier,
        key: `tier${normalizedTier}`,
        label: `Tier ${normalizedTier}`,
    };
}

export function getSummaryTierLabel(tier) {
    return getSummaryTierConfig(tier).label;
}

export function pluralizeSummaryLabel(label) {
    const normalized = String(label || '').trim();
    if (!normalized) return '';
    if (/^mythos$/i.test(normalized)) return normalized.slice(0, -1) + 'i';
    if (/^(series|odyssey)$/i.test(normalized)) return /s$/i.test(normalized) ? normalized : normalized + 's';
    return /y$/i.test(normalized) ? `${normalized.slice(0, -1)}ies` : `${normalized}s`;
}

export function getSummaryTypeKey(tier) {
    return getSummaryTierConfig(tier).key;
}

export function getSourceTierForTarget(targetTier) {
    return Math.max(0, normalizeTier(targetTier) - 1);
}

export function getDefaultSummaryTitleFormat(tier) {
    const config = getSummaryTierConfig(tier);
    if (config.tier <= 0) return '[000] - {{title}}';
    return `[${String(config.key || 'tier').toUpperCase()} 000] - {{title}}`;
}

export function getDefaultSummaryMinChildren(tier) {
    return normalizeTier(tier) <= 0 ? 0 : DEFAULT_MIN_CHILDREN;
}

export function normalizeSummaryMinChildren(value, fallback = DEFAULT_MIN_CHILDREN) {
    const normalizeCandidate = candidate => {
        const parsed = Number(candidate);
        if (!Number.isFinite(parsed)) {
            return null;
        }

        return Math.max(MIN_SUMMARY_CHILDREN, Math.trunc(parsed));
    };

    const normalizedValue = normalizeCandidate(value);
    if (normalizedValue !== null) {
        return normalizedValue;
    }

    const normalizedFallback = normalizeCandidate(fallback);
    if (normalizedFallback !== null) {
        return normalizedFallback;
    }

    return DEFAULT_MIN_CHILDREN;
}

export function isSummaryEntry(entry) {
    return getEntrySummaryTier(entry) > 0;
}

export function getEntrySummaryTier(entry) {
    if (!entry || typeof entry !== 'object') return 0;
    if (entry.stmbSummary === true) {
        const tier = normalizeTier(entry.stmbSummaryTier);
        return tier > 0 ? tier : getSummaryTypeTier(entry.type) || 1;
    }
    return entry.stmbArc === true ? 1 : getSummaryTypeTier(entry.type);
}

export function isEligibleSummarySourceEntry(entry, sourceTier) {
    if (!entry || typeof entry !== 'object') return false;
    if (entry[STMB_MANAGED_FLAG] !== true) return false;
    if (entry.disable) return false;
    return getEntrySummaryTier(entry) === normalizeTier(sourceTier);
}

export function migrateLorebookSummarySchema(lorebookData) {
    const entries = Object.values(lorebookData?.entries || {});
    let changed = false;

    for (const entry of entries) {
        if (!entry || typeof entry !== 'object') continue;

        const isLegacyArc = entry.stmbArc === true || String(entry.type || '').toLowerCase() === 'arc';
        if (isLegacyArc) {
            if (entry.stmbSummary !== true) {
                entry.stmbSummary = true;
                changed = true;
            }
            if (normalizeTier(entry.stmbSummaryTier) !== 1) {
                entry.stmbSummaryTier = 1;
                changed = true;
            }
            if (entry.type !== 'arc') {
                entry.type = 'arc';
                changed = true;
            }
        }

        if (entry.disabledByArcId !== undefined && entry.disabledBySummaryId === undefined) {
            entry.disabledBySummaryId = entry.disabledByArcId ?? null;
            changed = true;
        }

        if ('stmbArc' in entry) {
            delete entry.stmbArc;
            changed = true;
        }
        if ('disabledByArcId' in entry) {
            delete entry.disabledByArcId;
            changed = true;
        }
    }

    return changed;
}

export function identifyManagedSummaryEntries(entries, targetTier = null) {
    const normalizedTargetTier = targetTier === null || targetTier === undefined ? null : normalizeTier(targetTier);

    return Object.values(entries || {})
        .filter(entry => entry && entry[STMB_MANAGED_FLAG] === true && isSummaryEntry(entry))
        .filter(entry => normalizedTargetTier === null || getEntrySummaryTier(entry) === normalizedTargetTier)
        .sort((left, right) => {
            const leftSequence = parseSequenceFromTitle(left.comment || left.title || '') ?? Number(left.uid) ?? 0;
            const rightSequence = parseSequenceFromTitle(right.comment || right.title || '') ?? Number(right.uid) ?? 0;
            return leftSequence - rightSequence;
        });
}

const compareSummarySources = (left, right) => {
    const leftSequence = parseSequenceFromTitle(left.comment || left.title || '') ?? Number(left.uid) ?? 0;
    const rightSequence = parseSequenceFromTitle(right.comment || right.title || '') ?? Number(right.uid) ?? 0;
    return leftSequence - rightSequence;
};

/** Index eligible sources once. Automatic threshold checks need no title sorting. */
export function groupSummarySources(entries, { sort = true } = {}) {
    const groups = new Map();
    for (const entry of Object.values(entries || {})) {
        const tier = getEntrySummaryTier(entry);
        if (!isEligibleSummarySourceEntry(entry, tier)) continue;
        if (!groups.has(tier)) groups.set(tier, []);
        groups.get(tier).push(entry);
    }
    if (sort) {
        for (const group of groups.values()) group.sort(compareSummarySources);
    }
    return groups;
}

export function identifyEligibleSummarySourceEntries(entries, targetTier) {
    const sourceTier = getSourceTierForTarget(targetTier);
    return Object.values(entries || {})
        .filter(entry => isEligibleSummarySourceEntry(entry, sourceTier))
        .sort(compareSummarySources);
}

export function resolveSelectedSummarySourceEntries(entries, targetTier, selectedEntryIds = null) {
    const eligibleEntries = identifyEligibleSummarySourceEntries(entries, targetTier);
    if (!Array.isArray(selectedEntryIds)) {
        return eligibleEntries;
    }

    const selectedIds = new Set(selectedEntryIds.map(value => String(value)));
    return eligibleEntries.filter(entry => selectedIds.has(String(entry?.uid)));
}

export function resolveSummaryPromptPlaceholders(promptText, { targetTier = 1, childTier = null, parentTier = null } = {}) {
    const resolvedChildTier = childTier === null || childTier === undefined
        ? getSourceTierForTarget(targetTier)
        : childTier;
    const parentLabel = parentTier == null && Number(targetTier) === MAX_SUMMARY_TIER
        ? ''
        : getSummaryTierLabel(parentTier ?? (Number(targetTier) + 1));

    return String(promptText || '')
        .replace(/\{\{\s*stmbtier\s*\}\}/gi, getSummaryTierLabel(targetTier))
        .replace(/\{\{\s*stmbchildtier\s*\}\}/gi, getSummaryTierLabel(resolvedChildTier))
        .replace(/\{\{\s*stmbparenttier\s*\}\}/gi, parentLabel);
}

export function buildBriefsFromEntries(entries, localize = source => source) {
    const briefs = [];

    for (const entry of entries || []) {
        if (!entry || typeof entry !== 'object') continue;
        if (entry.__stmbGapMarker) {
            briefs.push({
                id: String(entry.id || `gap-${briefs.length + 1}`),
                order: Number.isFinite(Number(entry.order)) ? Number(entry.order) : 0,
                title: String(entry.title || localize('Chronology gap', 'STMemoryBooks_Consolidation_ChronologyGap')).trim(),
                content: String(entry.content || '').trim(),
                gapMarker: true,
            });
            continue;
        }
        briefs.push({
            id: String(entry.uid ?? ''),
            order: parseSequenceFromTitle(entry.comment ?? '') ?? 0,
            title: String(entry.comment || localize('Untitled', 'STMemoryBooks_Untitled')).trim(),
            content: String(entry.content || '').trim(),
        });
    }

    briefs.sort((left, right) => left.order - right.order);
    return briefs;
}

/** Builds the consolidation prompt with the selected block order and numbered sources. */
export function buildSummaryAnalysisPrompt({
    briefs,
    lockedSummaries = [],
    previousSummary = null,
    previousOrder = null,
    promptText = null,
    targetTier = 1,
    localize = source => source,
    blockOrder,
}) {
    if (!(typeof promptText === 'string' && promptText.trim())) {
        throw new Error('STMB consolidation prompt text is required before building an AI request.');
    }

    const header = resolveSummaryPromptPlaceholders(
        promptText,
        { targetTier },
    );
    const targetLabel = getSummaryTierLabel(targetTier).toUpperCase();
    const childTierLabel = getSummaryTierLabel(getSourceTierForTarget(targetTier));
    const childPlural = pluralizeSummaryLabel(childTierLabel);
    const childPluralLabel = childPlural.toUpperCase();
    const order = resolvePromptBlockOrder('consolidation', blockOrder);
    const accepted = [];
    const previous = [];
    const sources = [];
    const numberedSourceExample = `${childTierLabel} 001`;
    const locked = Array.isArray(lockedSummaries) ? lockedSummaries : [];
    const frame = (source, key, replacements = {}) => {
        let result = String(localize(source, key));
        for (const [name, value] of Object.entries(replacements)) {
            result = result.replaceAll(`{{${name}}}`, String(value));
        }
        return result;
    };

    const sourcesFollow = order.indexOf('sourceEntries') > order.indexOf('instructions');
    const memberIdsInstruction = sourcesFollow
        ? frame(
            'Important: member_ids must refer to the numbered source entries below, such as "001" or "{{example}}", not character names, groups, or participants.',
            'STMemoryBooks_Consolidation_MemberIdsInstruction',
            { example: numberedSourceExample },
        )
        : frame(
            'Important: member_ids must refer to the numbered source entries, such as "001" or "{{example}}", not character names, groups, or participants.',
            'STMemoryBooks_PromptOrder_MemberIdsInstruction',
            { example: numberedSourceExample },
        );

    if (locked.length > 0) {
        accepted.push(frame(
            '=== ACCEPTED {{tier}} SUMMARIES (CANON — DO NOT REWRITE, DO NOT DUPLICATE) ===',
            'STMemoryBooks_Consolidation_AcceptedSummariesStart',
            { tier: targetLabel },
        ));
        locked.forEach((item, index) => {
            const title = String(item?.title || `${getSummaryTierLabel(targetTier)} ${index + 1}`).trim();
            const summary = String(item?.summary || item?.content || '').trim();
            if (!summary) {
                return;
            }
            accepted.push(`--- ${title} ---`, summary, '');
        });
        accepted.push(frame(
            '=== END ACCEPTED {{tier}} SUMMARIES ===',
            'STMemoryBooks_Consolidation_AcceptedSummariesEnd',
            { tier: targetLabel },
        ));
        accepted.push('');
    }

    if (previousSummary) {
        previous.push(frame(
            '=== PREVIOUS {{tier}} (CANON — DO NOT REWRITE, DO NOT INCLUDE IN YOUR NEW SUMMARY) ===',
            'STMemoryBooks_Consolidation_PreviousSummaryStart',
            { tier: targetLabel },
        ));
        if (previousOrder !== null && previousOrder !== undefined) {
            previous.push(`${getSummaryTierLabel(targetTier)} ${previousOrder}`);
        }
        previous.push(String(previousSummary).trim());
        previous.push(frame(
            '=== END PREVIOUS {{tier}} ===',
            'STMemoryBooks_Consolidation_PreviousSummaryEnd',
            { tier: targetLabel },
        ));
        previous.push('');
    }

    sources.push(frame(
        '=== {{tier}} ===',
        'STMemoryBooks_Consolidation_SourceEntriesStart',
        { tier: childPluralLabel },
    ));
    briefs.forEach((brief, index) => {
        const sequence = String(index + 1).padStart(3, '0');
        sources.push(`=== ${childTierLabel} ${sequence} ===`);
        sources.push(`${localize('Title', 'STMemoryBooks_Consolidation_TitleLabel')}: ${String(brief.title || '').trim()}`);
        sources.push(`${brief.gapMarker
            ? localize('Note', 'STMemoryBooks_Consolidation_NoteLabel')
            : localize('Contents', 'STMemoryBooks_Consolidation_ContentsLabel')}: ${String(brief.content || '').trim()}`);
        sources.push(frame(
            '=== end {{tier}} {{number}} ===',
            'STMemoryBooks_Consolidation_SourceEntryEnd',
            { tier: childTierLabel, number: sequence },
        ));
        sources.push('');
    });
    sources.push(frame(
        '=== END {{tier}} ===',
        'STMemoryBooks_Consolidation_SourceEntriesEnd',
        { tier: childPluralLabel },
    ));
    sources.push('');

    const blocks = {
        instructions: [header, '', memberIdsInstruction, ''],
        acceptedSummaries: accepted,
        previousSummary: previous,
        sourceEntries: sources,
    };
    return order.flatMap(block => blocks[block]).join('\n');
}

export function parseSummaryJsonResponse(response, { responseShape = 'summary' } = {}) {
    const parsed = extractSummaryPayload(response, { allowRegeneration: responseShape === 'regeneration' });
    if (responseShape === 'regeneration') {
        if (
            typeof parsed?.title !== 'string' ||
            !parsed.title.trim() ||
            typeof parsed?.content !== 'string' ||
            !parsed.content.trim() ||
            !Array.isArray(parsed?.keywords)
        ) {
            throw makeSummaryParseError(
                'INVALID_REGENERATION_RESPONSE',
                'Regeneration must return title, content, and keywords.',
                String(response || ''),
            );
        }
        return {
            summaries: [{
                title: parsed.title.trim(),
                summary: parsed.content.trim(),
                keywords: normalizeKeywords(parsed.keywords),
                member_ids: [],
            }],
            unassigned_items: [],
        };
    }
    const summaries = Array.isArray(parsed.summaries)
        ? parsed.summaries
        : Array.isArray(parsed.arcs)
            ? parsed.arcs
            : [];
    const unassignedItems = Array.isArray(parsed.unassigned_items)
        ? parsed.unassigned_items
        : Array.isArray(parsed.unassigned_memories)
            ? parsed.unassigned_memories
            : [];

    return {
        summaries: summaries
            .filter(item =>
                item &&
                typeof item.title === 'string' &&
                item.title.trim() &&
                typeof item.summary === 'string' &&
                item.summary.trim(),
            )
            .map(item => ({
                title: item.title.trim(),
                summary: item.summary.trim(),
                keywords: normalizeKeywords(item.keywords),
                member_ids: Array.isArray(item.member_ids) ? item.member_ids.map(value => String(value || '').trim()).filter(Boolean) : [],
            })),
        unassigned_items: unassignedItems
            .filter(item =>
                item &&
                typeof item.id === 'string' &&
                item.id.trim() &&
                typeof item.reason === 'string',
            )
            .map(item => ({
                id: item.id.trim(),
                reason: item.reason,
            })),
    };
}

export function createSummaryCandidatesFromResponse(parsedResponse, sourceEntries, options = {}) {
    const briefs = buildBriefsFromEntries(sourceEntries);
    const realBriefs = briefs.filter(brief => !brief.gapMarker);
    const idResolver = new Map();
    const summaries = Array.isArray(parsedResponse?.summaries) ? parsedResponse.summaries : [];
    const allowAmbiguousAssignments = Boolean(options?.allowAmbiguousAssignments);

    if (!allowAmbiguousAssignments && summaries.length > 1) {
        const hasMissingMemberIds = summaries.some(item => !Array.isArray(item?.member_ids) || item.member_ids.length === 0);
        if (hasMissingMemberIds) {
            throw makeSummaryParseError(
                'AMBIGUOUS_MEMBER_IDS',
                'Every summary in a multi-summary response must provide member_ids to avoid ambiguous assignment.',
                JSON.stringify(parsedResponse ?? {}),
            );
        }
    }

    briefs.forEach((brief, index) => {
        if (brief.gapMarker) return;
        const uid = String(brief.id);
        idResolver.set(uid, uid);
        const sequence = String(index + 1).padStart(3, '0');
        idResolver.set(sequence, uid);
        idResolver.set(String(index + 1), uid);
    });

    const resolveId = value => {
        const rawValue = String(value || '').trim();
        if (!rawValue) return null;

        const exactMatch = idResolver.get(rawValue);
        if (exactMatch) return exactMatch;

        const sequence = parseSequenceFromTitle(rawValue);
        if (!Number.isFinite(sequence)) return null;

        return idResolver.get(String(sequence).padStart(3, '0')) || idResolver.get(String(sequence)) || null;
    };
    const allBriefIds = realBriefs.map(brief => String(brief.id));
    const unassignedIds = new Set();
    for (const item of parsedResponse.unassigned_items || []) {
        const resolved = resolveId(item.id);
        if (resolved) unassignedIds.add(resolved);
    }
    const inferredMemberIds = summaries.length > 1 ? inferSummaryMemberIdsFromText(summaries, realBriefs) : [];

    const summaryCandidates = [];
    for (let index = 0; index < summaries.length; index++) {
        const item = summaries[index];
        const hasExplicitMemberIds = Array.isArray(item.member_ids) && item.member_ids.length > 0;
        const resolvedMemberIds = hasExplicitMemberIds ? item.member_ids.map(resolveId) : [];
        const memberIdsClear = hasExplicitMemberIds
            && resolvedMemberIds.length > 0
            && resolvedMemberIds.every(id => id !== null);
        let memberIds = hasExplicitMemberIds
            ? resolvedMemberIds.filter(Boolean)
            : [];
        if (memberIds.length === 0 && summaries.length > 1 && (allowAmbiguousAssignments || hasExplicitMemberIds)) {
            memberIds = inferredMemberIds[index] || [];
        }
        if (!allowAmbiguousAssignments && memberIds.length === 0 && summaries.length > 1) {
            throw makeSummaryParseError(
                'AMBIGUOUS_MEMBER_IDS',
                'A multi-summary response contained missing or unresolvable member_ids.',
                JSON.stringify(parsedResponse ?? {}),
            );
        }
        if (memberIds.length === 0 && (allowAmbiguousAssignments || !hasExplicitMemberIds)) {
            memberIds = allBriefIds;
        }
        if (memberIds.length === 0) {
            throw makeSummaryParseError(
                'AMBIGUOUS_MEMBER_IDS',
                'A summary response contained unresolvable member_ids.',
                JSON.stringify(parsedResponse ?? {}),
            );
        }
        memberIds = Array.from(new Set(memberIds)).filter(id => !unassignedIds.has(id));
        if (memberIds.length === 0) continue;

        summaryCandidates.push({
            title: item.title,
            summary: item.summary,
            keywords: normalizeKeywords(item.keywords),
            memberIds,
            memberIdsClear,
        });
    }

    return {
        summaryCandidates,
        leftovers: realBriefs.map(brief => String(brief.id)).filter(id => !summaryCandidates.some(candidate => candidate.memberIds.includes(id))),
    };
}

export function fingerprintLorebookEntry(entry) {
    if (!entry || typeof entry !== 'object') {
        return '';
    }

    return JSON.stringify({
        uid: entry.uid,
        comment: entry.comment || '',
        content: entry.content || '',
        disable: Boolean(entry.disable),
        stmemorybooks: Boolean(entry.stmemorybooks),
        stmbSummary: Boolean(entry.stmbSummary),
        stmbSummaryTier: entry.stmbSummaryTier ?? null,
        type: entry.type ?? null,
        characterFilter: entry.characterFilter ?? null,
        group: entry.group ?? '',
        STMB_inclusionGroup: entry.STMB_inclusionGroup ?? '',
        STMB_canonical: entry.STMB_canonical ?? null,
        STMB_memoryRole: entry.STMB_memoryRole ?? null,
        STMB_canonicalLorebook: entry.STMB_canonicalLorebook ?? '',
        STMB_canonicalEntryUid: entry.STMB_canonicalEntryUid ?? null,
        STMB_canonicalMemoryNumber: entry.STMB_canonicalMemoryNumber ?? null,
    });
}

function normalizeSummaryCharacterFilterNames(value) {
    const result = [];
    const seen = new Set();
    for (const item of Array.isArray(value) ? value : []) {
        const name = String(item || '').trim();
        if (!name || seen.has(name)) continue;
        seen.add(name);
        result.push(name);
    }
    return result;
}

function collectSummarySourceCharacterFilter(summaryCandidate, sourceEntries) {
    if (Array.isArray(summaryCandidate?.characterFilterNames)) {
        const names = normalizeSummaryCharacterFilterNames(summaryCandidate.characterFilterNames);
        return names.length > 0 ? { isExclude: false, names, tags: [] } : null;
    }

    const sourceIds = new Set((summaryCandidate?.memberIds || []).map(String));
    if (sourceIds.size === 0) return null;
    const included = [];
    const excluded = new Set();
    const includedSet = new Set();
    for (const entry of sourceEntries || []) {
        if (!entry || entry.__stmbGapMarker || !sourceIds.has(String(entry.uid))) continue;
        const names = normalizeSummaryCharacterFilterNames(entry.characterFilter?.names);
        if (names.length === 0) return null;
        if (entry.characterFilter?.isExclude) {
            for (const name of names) excluded.add(name);
        } else {
            for (const name of names) {
                if (!includedSet.has(name)) {
                    includedSet.add(name);
                    included.push(name);
                }
            }
        }
    }
    const names = included.filter(name => !excluded.has(name));
    return names.length > 0 ? { isExclude: false, names, tags: [] } : null;
}

/** Indexes sources for commit and review. Duplicate UIDs cannot identify a unique source. */
export function indexSummarySourcesByUid(lorebookData) {
    const entries = new Map();
    for (const entry of Object.values(lorebookData?.entries || {})) {
        const uid = String(entry?.uid);
        entries.set(uid, entries.has(uid) ? null : entry);
    }
    return entries;
}

export function verifySummarySourceFingerprints(lorebookData, expected, sourceIds = null) {
    const expectedEntries = expected && typeof expected === 'object' ? expected : {};
    const idsToCheck = sourceIds
        ? Array.from(new Set(Array.from(sourceIds).map(String)))
        : Object.keys(expectedEntries);
    if (idsToCheck.length === 0) {
        return;
    }

    const entries = indexSummarySourcesByUid(lorebookData);
    for (const uid of idsToCheck) {
        const fingerprint = expectedEntries[String(uid)];
        if (!fingerprint) {
            continue;
        }
        const freshEntry = entries.get(uid);
        if (!freshEntry || fingerprintLorebookEntry(freshEntry) !== fingerprint) {
            const error = new Error('Consolidation sources changed. Review the current lorebook before starting a new consolidation.');
            error.name = 'StmbJobNeedsReview';
            error.status = 409;
            error.type = 'StmbSourceChanged';
            throw error;
        }
    }
}

export function getNextSummaryNumber(lorebookData, targetTier = 1) {
    const entries = identifyManagedSummaryEntries(lorebookData?.entries || {}, targetTier);
    let max = 0;

    for (const entry of entries) {
        const sequence = parseSequenceFromTitle(entry.comment || '');
        if (Number.isFinite(sequence) && sequence > max) {
            max = sequence;
        }
    }

    return max + 1;
}

export function formatSummaryTitle(targetTier, format, baseTitle, sequenceNumber) {
    const safeTitle = String(baseTitle || '').trim();
    let title = String(format || '').trim() || getDefaultSummaryTitleFormat(targetTier);
    title = title.replace(/\{\{\s*title\s*\}\}/g, safeTitle);

    const numbered = title.match(/\[([^\]]*?)(0{2,})([^\]]*?)\]/);
    if (numbered) {
        const digits = numbered[2].length;
        const padded = String(sequenceNumber).padStart(digits, '0');
        return title.replace(numbered[0], `[${numbered[1]}${padded}${numbered[3]}]`);
    }

    const typeKey = String(getSummaryTypeKey(targetTier) || 'tier').toUpperCase();
    return `[${typeKey} ${String(sequenceNumber).padStart(3, '0')}] ${safeTitle}`;
}

export function createManagedSummaryEntryData(summaryCandidate, {
    targetTier = 1,
    titleFormat = null,
    sequenceNumber = 1,
    sourceEntries = [],
    includeSourceUids = false,
} = {}) {
    targetTier = requireSummaryTarget(targetTier);
    const entry = {
        comment: formatSummaryTitle(targetTier, titleFormat, summaryCandidate.title, sequenceNumber),
        content: String(summaryCandidate.summary || '').trim(),
        key: normalizeKeywords(summaryCandidate.keywords),
        [STMB_MANAGED_FLAG]: true,
        stmbSummary: true,
        stmbSummaryTier: targetTier,
        type: getSummaryTypeKey(targetTier),
        disable: false,
    };
    const characterFilter = collectSummarySourceCharacterFilter(summaryCandidate, sourceEntries);
    const sourceIds = new Set((summaryCandidate.memberIds || []).map(String));
    const roles = new Set(sourceEntries.filter(source => sourceIds.has(String(source.uid))).map(getStmbMemoryRole).filter(Boolean));
    if (roles.size > 1) throw new Error('Cannot consolidate different memory roles together.');
    if (roles.size === 1) entry.STMB_memoryRole = [...roles][0];
    if (characterFilter) entry.characterFilter = characterFilter;
    Object.assign(entry, collectNarratorSourceMetadata(sourceEntries, summaryCandidate?.memberIds));
    if (summaryCandidate?.inclusionGroup) {
        entry.group = String(summaryCandidate.inclusionGroup);
        entry.STMB_inclusionGroup = String(summaryCandidate.inclusionGroup);
    }
    if (includeSourceUids) {
        entry.stmbSourceEntryUids = [...new Set(
            (summaryCandidate?.memberIds || [])
                .map(value => Number(value))
                .filter(Number.isSafeInteger),
        )];
    }
    return entry;
}
