import { readPersonasDocument } from './persona-repository.js';

const COMMON = {
    en: 'i me my mine myself we us our you your he him his she her they them their it its a an the is am are was were be been being have has had do did does and or but for as in on by at to of with from into out up down that this these those there here then so just not no if what who when how why all can could would will like about now more very some one too than back said'
        + ' get gets getting got gotten go goes going went gone come comes coming came want wants wanting wanted'
        + ' know knows knowing knew known think thinks thinking thought see sees seeing saw seen look looks looking looked'
        + ' feel feels feeling felt say says saying',
    de: 'ich mich mir mein meine du dich dir dein wir uns ihr sie er es ihn ihm sich der die das ein eine einen einem einer des den dem ist sind war waren bin bist hat habe haben und oder aber auch mit von auf zu in im an am aus für wie als nicht noch so nur dann da dass was wenn um',
    fr: 'je me moi tu te toi il elle on nous vous ils elles lui leur mon ma mes ton ta tes son sa ses un une des le la les de du au aux à en et ou mais pour dans sur par avec que qui ce cette est suis sont était ai a pas ne se si plus comme bien tout',
    ja: 'の に は を た が で て と し れ さ ある いる する から な こと として い や など だ です ます ない この その あの 彼 彼女 私 僕 あなた も か へ まで よ ね そう それ これ という う ん にも だけ もう なる',
    pt: 'eu me mim meu minha tu você ele ela nós vocês eles elas seu sua um uma uns umas o a os as de da das do dos em no na nos nas que se é e ou mas para por com ao à como não mais foi está era ser tem isso só já muito quando',
    ru: 'я меня мне мой ты тебя он она его её ее мы они их вы это как что и но а или в на с к у за от по из о об не да нет же так то был была было быть есть для все всё еще уже только чтобы когда если бы он ей ему себя',
};
const families = ['Claude', 'GPT', 'Gemini', 'Llama', 'Mistral', 'Mixtral', 'DeepSeek', 'Qwen', 'Grok', 'Gemma', 'Cohere', 'Yi', 'Phi', 'Kimi', 'GLM', 'Command', 'Nova', 'Jamba', 'MiniMax'];
const familyPattern = new RegExp('(?:^|[-_. ])(' + families.join('|') + ')(?=$|[-_. :0-9])', 'i');

/** Only expose known family names, never provider paths or custom model identifiers. */
export function modelFamily(model) {
    if (typeof model !== 'string') return;
    const name = model.split('/').pop();
    const match = familyPattern.exec(name);
    return match && families.find(family => family.toLowerCase() === match[1].toLowerCase());
}

/** Resolve saved local avatar references without trusting remote URLs or display names. */
export function personaLookup(directories, hash, names) {
    let registry;
    try {
        registry = readPersonasDocument(directories).personas;
    } catch {
        return () => null;
    }
    for (const persona of Object.values(registry)) names.add(persona.name);
    const ids = new Map(Object.keys(registry).filter(key => !/[/\\:\0]/.test(key)).map(key => [key, hash(key)]));
    return value => {
        if (typeof value !== 'string' || !ids.size) return null;
        if (/^\/?thumbnail\?/.test(value)) {
            const params = new URLSearchParams(value.slice(value.indexOf('?')));
            return params.get('type') === 'persona' ? ids.get(params.get('file')) ?? null : null;
        }
        const legacy = /^\/?User(?:%20| )Avatars\/([^/?#]+)$/.exec(value);
        if (!legacy) return null;
        try {
            return ids.get(decodeURIComponent(legacy[1])) ?? null;
        } catch {
            return null;
        }
    };
}

/** Retain only the top three positions, grouping identical ties within a chat/day. */
function remember(top, words, chat, day, character) {
    if (!words) return;
    const lowest = top.at(-1);
    if (lowest && lowest.words > words && lowest.rank + lowest.count > 3) return;
    let level = top.find(item => item.words === words);
    if (!level) {
        level = { words, count: 0, rows: new Map() };
        top.push(level);
        top.sort((a, b) => b.words - a.words);
    }
    level.count++;
    let rank = 1;
    for (const item of top) {
        item.rank = rank;
        rank += item.count;
    }
    while (top.at(-1).rank > 3) top.pop();
    if (level.rank > 3) return;
    const key = [chat, day, character].join('/');
    const row = level.rows.get(key) ?? { chat, day, character, count: 0 };
    row.count++;
    level.rows.set(key, row);
}

/** Track the most active circular three-hour interval in local wall time. */
function peak(minutes) {
    let count = minutes.slice(0, 180).reduce((sum, n) => sum + n, 0);
    let best = { start: 0, count };
    for (let start = 1; start < 1440; start++) {
        count += minutes[(start + 179) % 1440] - minutes[start - 1];
        if (count > best.count) best = { start, count };
    }
    return best.count ? best : null;
}

/** Keep a bounded ranking with the original lexical tie-break. */
function rankWord(top, word, count) {
    if (!count) return;
    let index = top.length;
    while (index > 0) {
        const previous = top[index - 1];
        if (previous.count > count || (previous.count === count && previous.word < word)) break;
        index--;
    }
    if (index >= 40) return;
    top.splice(index, 0, { word, count });
    if (top.length > 40) top.pop();
}

/** Normalize each selected user word once. Keep up to 40 words per scope after scanning. */
export function wordCounter(locale) {
    const list = COMMON[locale.split('-')[0]] ?? COMMON.en;
    const common = new Set(list.split(' '));
    // Exact frequencies cost one entry per distinct word. Spill to temporary SQLite if vocabulary outgrows the scan heap.
    const vocabulary = new Map();
    const normalize = segment => segment.normalize('NFC').toLowerCase();
    return {
        count(segment, scopes) {
            const word = normalize(segment);
            if (common.has(word) || !/^\p{L}[\p{L}\p{M}'’]*$/u.test(word)) return;
            // Limit 's to common contractions so ordinary possessives remain eligible.
            if (list === COMMON.en && /(?:n['’]t|['’](?:m|re|ve|ll|d)|^(?:he|she|it|that|there|here|what|who|where|when|why|how|let)['’]s|^y['’]all)$/u.test(word)) return;
            let counts = vocabulary.get(word);
            if (!counts) {
                counts = { combined: 0, individual: 0, group: 0 };
                vocabulary.set(word, counts);
            }
            for (const scope of scopes) counts[scope.type]++;
        },
        finish(names, segmenter) {
            // Historical speaker names can first appear after their mentions.
            for (const name of names) {
                for (const part of segmenter.segment(name)) {
                    if (!part.isWordLike) continue;
                    const word = normalize(part.segment);
                    vocabulary.delete(word);
                    vocabulary.delete(word + '\'s');
                    vocabulary.delete(word + '’s');
                }
            }
            const winners = { combined: [], individual: [], group: [] };
            for (const [word, counts] of vocabulary) {
                for (const type of ['combined', 'individual', 'group']) {
                    rankWord(winners[type], word, counts[type]);
                }
            }
            vocabulary.clear();
            return winners;
        },
    };
}

/** Additional tallies for one existing deduplication scope. */
export function collectRecords(type) {
    const minutes = new Uint32Array(1440);
    const days = {};
    const models = {};
    const personas = new Map();
    const user = [];
    const replies = [];
    function persona(id) {
        if (!personas.has(id)) personas.set(id, { id, days: new Set(), chats: 0, messages: 0, words: 0, pairs: {} });
        return personas.get(id);
    }
    function pair(id, character, words, messages = 1, authored = false) {
        if (!id || !character) return;
        const entry = persona(id).pairs[character] ??= { words: 0, messages: 0, userMessages: 0 };
        entry.words += words;
        entry.messages += messages;
        if (authored) entry.userMessages++;
    }
    return {
        type, pair,
        active(id, day, chat) {
            if (!id) return;
            const entry = persona(id);
            if (day) entry.days.add(day);
            if (entry.last !== chat) entry.chats++;
            entry.last = chat;
        },
        message({ day, minute, chat, character, id, isUser, words, family }) {
            if (day) {
                const daily = days[day] ??= { messages: 0, userMessages: 0, userWords: 0 };
                daily.messages++;
                if (isUser) {
                    daily.userMessages++;
                    daily.userWords += words;
                    if (minute != null) minutes[minute]++;
                }
            }
            remember(isUser ? user : replies, words, chat, day, character);
            if (isUser && id) {
                const entry = persona(id);
                entry.messages++;
                entry.words += words;
                pair(id, character, words, 1, true);
            } else if (!isUser) {
                if (family) models[family] = (models[family] ?? 0) + 1;
                pair(id, character, words);
            }
        },
        finish(topWords) {
            const records = top => top.flatMap(({ words, rows }) => Array.from(rows.values(), row => ({ ...row, words })));
            return {
                days, peak: peak(minutes), models, topWords, favorite: topWords[0] ?? null, user: records(user), replies: records(replies),
                personas: Array.from(personas.values(), ({ days, last: _last, ...item }) => ({ ...item, days: days.size })),
            };
        },
    };
}
