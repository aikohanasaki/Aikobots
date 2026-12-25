import moment from 'moment';
import seedrandom from 'seedrandom';
import droll from 'droll';

/** Resolves history-dependent macros from the admitted, complete chat snapshot. */
export function resolveHistoryMacroValues(messages, snapshot, parseTimestamp) {
    const find = (filter = () => true, excludeSwipe = true) => messages.findLastIndex(message =>
        message && (!excludeSwipe || !message.swipes || !(message.swipe_id >= message.swipes.length)) && filter(message));
    const last = find();
    const user = find(message => message.is_user && !message.is_system);
    const character = find(message => !message.is_user && !message.is_system);
    const swipe = messages[find(() => true, false)];
    let seenMessage = false;
    let idle = 'just now';
    for (let i = messages.length - 1; i >= 0; i--) {
        const message = messages[i];
        if (!message || message.is_system) continue;
        if (message.is_user && seenMessage) {
            const timestamp = message.send_date ? parseTimestamp(message.send_date, NaN) : NaN;
            if (Number.isFinite(timestamp)) {
                idle = moment.duration(moment(snapshot.now).diff(timestamp)).locale(snapshot.locale || 'en').humanize();
            }
            break;
        }
        seenMessage = true;
    }
    return {
        lastMessage: messages[last]?.mes ?? '',
        lastMessageId: last < 0 ? '' : String(last),
        lastUserMessage: messages[user]?.mes ?? '',
        lastCharMessage: messages[character]?.mes ?? '',
        lastSwipeId: swipe?.swipes?.length ?? '',
        currentSwipeId: swipe?.swipe_id == null ? '' : swipe.swipe_id + 1,
        idle_duration: idle,
    };
}

function escapeRegex(string) {
    return String(string).replace(/[/\-\\^$*+?.()|[\]{}]/g, '\\$&');
}

function getStringHash(str, seed = 0) {
    let h1 = 0xdeadbeef ^ seed;
    let h2 = 0x41c6ce57 ^ seed;
    for (let i = 0, ch; i < str.length; i++) {
        ch = str.charCodeAt(i);
        h1 = Math.imul(h1 ^ ch, 2654435761);
        h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

function sanitizeMacroValue(value) {
    if (typeof value === 'string') {
        return value;
    }
    if (value === null || value === undefined) {
        return '';
    }
    if (value instanceof Date) {
        return value.toISOString();
    }
    if (typeof value === 'object') {
        return JSON.stringify(value);
    }
    return String(value);
}

function isDigitsOnly(str) {
    return typeof str === 'string' && /^\d+$/.test(str);
}

function parseVariableValue(value) {
    if (typeof value !== 'string') {
        return value ?? '';
    }
    return (value.trim() === '' || isNaN(Number(value))) ? value : Number(value);
}

function buildOutletValues(extensionPrompts = {}) {
    const outletValues = {};
    for (const [key, prompt] of Object.entries(extensionPrompts || {})) {
        const match = /^customWIOutlet_(.+)$/.exec(key);
        if (!match) {
            continue;
        }
        outletValues[match[1]] = String(prompt?.value ?? prompt?.resolvedValue ?? '');
    }
    return outletValues;
}

function buildOutletSegmentValues(extensionPrompts = {}) {
    const outletSegmentValues = {};
    for (const [key, prompt] of Object.entries(extensionPrompts || {})) {
        const match = /^customWIOutlet_(.+)$/.exec(key);
        if (!match) {
            continue;
        }

        outletSegmentValues[match[1]] = Array.isArray(prompt?.contentSegments)
            ? structuredClone(prompt.contentSegments)
            : [];
    }
    return outletSegmentValues;
}

const ESCAPED_COMMA_SENTINEL = '__ST_ESCAPED_COMMA_7F3F5E9A__';
let hasWarnedBannedMacroDeprecation = false;

function splitEscapedList(listString) {
    return String(listString || '')
        .replace(/\\,/g, ESCAPED_COMMA_SENTINEL)
        .split(',')
        .map(item => item.trim().replaceAll(ESCAPED_COMMA_SENTINEL, ','));
}

function warnBannedMacroDeprecated() {
    if (hasWarnedBannedMacroDeprecation) {
        return;
    }

    hasWarnedBannedMacroDeprecation = true;
    console.warn('{{banned "...}}" is deprecated and no longer adds banned word sequences. The macro is stripped from prompts.');
}

export function createMacroState(snapshot = {}, extensionPrompts = {}) {
    return {
        values: { ...(snapshot?.values || {}) },
        registeredValues: { ...(snapshot?.registeredValues || {}) },
        localVariables: { ...(snapshot?.localVariables || {}) },
        globalVariables: { ...(snapshot?.globalVariables || {}) },
        chatId: String(snapshot?.chatId || ''),
        now: moment(snapshot?.now || undefined),
        outletValues: buildOutletValues(extensionPrompts),
        outletSegmentValues: buildOutletSegmentValues(extensionPrompts),
    };
}

export function refreshMacroOutletValues(macroState, extensionPrompts = {}) {
    if (!macroState || typeof macroState !== 'object') {
        return;
    }
    macroState.outletValues = buildOutletValues(extensionPrompts);
    macroState.outletSegmentValues = buildOutletSegmentValues(extensionPrompts);
}

const POTENTIAL_MACRO_PATTERN = /\{\{|<(?:user|bot|char|charifnotgroup|group)>/i;

export function evaluatePromptMacros(content, env = {}, { additional = {}, macroState = null, postProcessFn = (x) => x } = {}) {
    if (!content) {
        return '';
    }

    const rawContent = String(content);
    if (!POTENTIAL_MACRO_PATTERN.test(rawContent)) {
        return rawContent;
    }

    const state = macroState || createMacroState();
    const nonce = `${state.chatId || state.now.valueOf()}-${Math.random().toString(36).slice(2)}`;
    let originalUsed = false;
    const filteredEnv = Object.fromEntries(Object.entries(env || {}).filter(([key]) => !String(key).startsWith('__')));
    const filteredAdditional = Object.fromEntries(Object.entries(additional || {}).filter(([key]) => key !== 'original'));
    const runtimeEnv = {
        ...state.values,
        ...filteredEnv,
        ...filteredAdditional,
        ...state.registeredValues,
    };

    if (typeof additional?.original === 'string') {
        runtimeEnv.original = () => {
            if (originalUsed) {
                return '';
            }
            originalUsed = true;
            return additional.original;
        };
    }

    const getValue = (key) => {
        const value = runtimeEnv[key];
        return sanitizeMacroValue(typeof value === 'function' ? value(nonce) : value);
    };

    const getLocalVariable = (name) => parseVariableValue(state.localVariables[String(name).trim()]);
    const getGlobalVariable = (name) => parseVariableValue(state.globalVariables[String(name).trim()]);
    const setLocalVariable = (name, value) => {
        state.localVariables[String(name).trim()] = String(value ?? '');
        return '';
    };
    const setGlobalVariable = (name, value) => {
        state.globalVariables[String(name).trim()] = String(value ?? '');
        return '';
    };
    const addVariableValue = (currentValue, value) => {
        const increment = Number(value);
        const currentNumber = (currentValue == null || currentValue === '') ? 0 : Number(currentValue);
        if (isNaN(increment) || isNaN(currentNumber)) {
            return String(currentValue || '') + String(value ?? '');
        }
        return String(currentNumber + increment);
    };

    let result = rawContent;
    const macros = [
        { regex: /<USER>/gi, replace: () => getValue('user') },
        { regex: /<BOT>/gi, replace: () => getValue('char') },
        { regex: /<CHAR>/gi, replace: () => getValue('char') },
        { regex: /<CHARIFNOTGROUP>/gi, replace: () => getValue('group') ? '' : getValue('char') },
        { regex: /<GROUP>/gi, replace: () => getValue('group') },
        { regex: /{{roll(?:::|[ :])([^}]+)}}/gi, replace: (_, formulaText) => {
            let formula = String(formulaText || '').trim();
            if (isDigitsOnly(formula)) {
                formula = `1d${formula}`;
            }
            if (!droll.validate(formula)) {
                return '';
            }
            const roll = droll.roll(formula);
            return roll === false ? '' : String(roll.total);
        } },
        { regex: /{{setvar::([^:]+)::([^}]*)}}/gi, replace: (_, name, value) => setLocalVariable(name, value) },
        { regex: /{{addvar::([^:]+)::([^}]+)}}/gi, replace: (_, name, value) => {
            state.localVariables[String(name).trim()] = addVariableValue(state.localVariables[String(name).trim()], value);
            return '';
        } },
        { regex: /{{incvar::([^}]+)}}/gi, replace: (_, name) => {
            state.localVariables[String(name).trim()] = addVariableValue(state.localVariables[String(name).trim()], 1);
            return state.localVariables[String(name).trim()];
        } },
        { regex: /{{decvar::([^}]+)}}/gi, replace: (_, name) => {
            state.localVariables[String(name).trim()] = addVariableValue(state.localVariables[String(name).trim()], -1);
            return state.localVariables[String(name).trim()];
        } },
        { regex: /{{getvar::([^}]+)}}/gi, replace: (_, name) => sanitizeMacroValue(getLocalVariable(name)) },
        { regex: /{{setglobalvar::([^:]+)::([^}]*)}}/gi, replace: (_, name, value) => setGlobalVariable(name, value) },
        { regex: /{{addglobalvar::([^:]+)::([^}]+)}}/gi, replace: (_, name, value) => {
            state.globalVariables[String(name).trim()] = addVariableValue(state.globalVariables[String(name).trim()], value);
            return '';
        } },
        { regex: /{{incglobalvar::([^}]+)}}/gi, replace: (_, name) => {
            state.globalVariables[String(name).trim()] = addVariableValue(state.globalVariables[String(name).trim()], 1);
            return state.globalVariables[String(name).trim()];
        } },
        { regex: /{{decglobalvar::([^}]+)}}/gi, replace: (_, name) => {
            state.globalVariables[String(name).trim()] = addVariableValue(state.globalVariables[String(name).trim()], -1);
            return state.globalVariables[String(name).trim()];
        } },
        { regex: /{{getglobalvar::([^}]+)}}/gi, replace: (_, name) => sanitizeMacroValue(getGlobalVariable(name)) },
        { regex: /{{newline}}/gi, replace: () => '\n' },
        { regex: /(?:\r?\n)*{{trim}}(?:\r?\n)*/gi, replace: () => '' },
        { regex: /{{noop}}/gi, replace: () => '' },
        { regex: /{{input}}/gi, replace: () => sanitizeMacroValue(state.values.input ?? '') },
    ];

    for (const [key] of Object.entries(runtimeEnv)) {
        const regex = new RegExp(`{{${escapeRegex(key)}}}`, 'gi');
        macros.push({ regex, replace: () => getValue(key) });
    }

    macros.push(
        { regex: /{{maxPrompt}}/gi, replace: () => sanitizeMacroValue(state.values.maxPrompt ?? '') },
        { regex: /{{lastMessage}}/gi, replace: () => sanitizeMacroValue(state.values.lastMessage ?? '') },
        { regex: /{{lastMessageId}}/gi, replace: () => sanitizeMacroValue(state.values.lastMessageId ?? '') },
        { regex: /{{lastUserMessage}}/gi, replace: () => sanitizeMacroValue(state.values.lastUserMessage ?? '') },
        { regex: /{{lastCharMessage}}/gi, replace: () => sanitizeMacroValue(state.values.lastCharMessage ?? '') },
        { regex: /{{firstIncludedMessageId}}/gi, replace: () => sanitizeMacroValue(state.values.firstIncludedMessageId ?? '') },
        { regex: /{{firstDisplayedMessageId}}/gi, replace: () => sanitizeMacroValue(state.values.firstDisplayedMessageId ?? '') },
        { regex: /{{lastSwipeId}}/gi, replace: () => sanitizeMacroValue(state.values.lastSwipeId ?? '') },
        { regex: /{{currentSwipeId}}/gi, replace: () => sanitizeMacroValue(state.values.currentSwipeId ?? '') },
        { regex: /{{reverse:(.+?)}}/gi, replace: (_, value) => Array.from(String(value ?? '')).reverse().join('') },
        { regex: /\{\{\/\/([\s\S]*?)\}\}/g, replace: () => '' },
        { regex: /{{time}}/gi, replace: () => state.now.format('LT') },
        { regex: /{{date}}/gi, replace: () => state.now.format('LL') },
        { regex: /{{weekday}}/gi, replace: () => state.now.format('dddd') },
        { regex: /{{isotime}}/gi, replace: () => state.now.format('HH:mm') },
        { regex: /{{isodate}}/gi, replace: () => state.now.format('YYYY-MM-DD') },
        { regex: /{{datetimeformat +([^}]*)}}/gi, replace: (_, format) => state.now.format(format) },
        { regex: /{{idle_duration}}/gi, replace: () => sanitizeMacroValue(state.values.idle_duration ?? '') },
        { regex: /{{time_UTC([-+]\d+)}}/gi, replace: (_, offset) => moment(state.now).utc().utcOffset(parseInt(offset, 10)).format('LT') },
        { regex: /{{outlet::(.+?)}}/gi, replace: (_, key) => sanitizeMacroValue(state.outletValues[String(key).trim()] ?? '') },
        { regex: /{{timeDiff::(.*?)::(.*?)}}/gi, replace: (_, left, right) => {
            const leftMoment = moment(left);
            const rightMoment = moment(right);
            if (!leftMoment.isValid() || !rightMoment.isValid()) {
                return '';
            }
            return moment.duration(leftMoment.diff(rightMoment)).humanize(true);
        } },
        { regex: /{{banned "(.*)"}}/gi, replace: () => {
            warnBannedMacroDeprecated();
            return '';
        } },
        { regex: /{{random\s?::?([^}]+)}}/gi, replace: (_, listString) => {
            const list = String(listString || '').includes('::')
                ? String(listString).split('::')
                : splitEscapedList(listString);
            if (list.length === 1 && list[0] === '') {
                return '';
            }
            const rng = seedrandom(undefined, { entropy: true });
            return list[Math.floor(rng() * list.length)] ?? '';
        } },
        { regex: /{{pick\s?::?([^}]+)}}/gi, replace: (_, listString, matchOffset) => {
            const list = String(listString || '').includes('::')
                ? String(listString).split('::')
                : splitEscapedList(listString);
            if (list.length === 1 && list[0] === '') {
                return '';
            }
            // Match offset differentiates multiple {{pick}} macros within the same content.
            const combinedSeedString = `${getStringHash(state.chatId)}-${getStringHash(rawContent)}-${matchOffset}`;
            const finalSeed = getStringHash(combinedSeedString);
            const rng = seedrandom(finalSeed);
            return list[Math.floor(rng() * list.length)] ?? '';
        } },
    );

    const MAX_MACRO_PASSES = 10;
    for (let pass = 0; pass < MAX_MACRO_PASSES && result; pass++) {
        let changed = false;

        for (const macro of macros) {
            if (!macro.regex.source.startsWith('<') && !result.includes('{{')) {
                break;
            }
            try {
                const next = result.replace(
                    macro.regex,
                    (...args) => postProcessFn(sanitizeMacroValue(macro.replace(...args))),
                );
                changed ||= next !== result;
                result = next;
            } catch (error) {
                console.warn(`Macro replacement failed for pattern: ${macro.regex.source}`, error);
            }
        }

        if (!changed) {
            break;
        }
    }

    return result;
}
