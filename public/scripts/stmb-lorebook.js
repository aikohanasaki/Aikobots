import {
    getChatSaveRevision,
    refreshAfterStmbSave,
    chat_metadata,
    getCurrentChatId,
    name1,
    name2,
} from '../script.js';
import { bindStmbLorebook } from './stmb-api.js';
import { buildStmbSceneContext, getStmbChatKey } from './stmb-scene.js';
import { getContext } from './extensions.js';
import {
    assignLorebookToChat,
    updateWorldInfoList,
    isReservedTemplateWorldName,
    loadWorldInfo,
    METADATA_KEY,
    world_names,
} from './world-info.js';
import { showLorebookPickerPopup, showLorebookRecoveryPopup } from './stmb-popups.js';
import { calculateLorebookStats as calculateLorebookStatsCore } from './stmb-core.js';

import { getSanitizedFilename } from './utils.js';
import { translate } from './i18n.js';

export class StmbLorebookHandledError extends Error {
    constructor(message = '') {
        super(String(message || ''));
        this.name = 'StmbLorebookHandledError';
        this.handled = true;
    }
}

export function isStmbLorebookHandledError(error) {
    return Boolean(error?.handled) || error instanceof StmbLorebookHandledError;
}

function renderLorebookNameTemplate(template) {
    return String(template || 'LTM - {{char}} - {{chat}}')
        .replace(/\{\{char\}\}/g, String(name2 || 'Character'))
        .replace(/\{\{user\}\}/g, String(name1 || 'User'))
        .replace(/\{\{chat\}\}/g, String(getCurrentChatId() || 'Chat'));
}

async function generateAutoLorebookName(template) {
    const renderedName = renderLorebookNameTemplate(template)
        .replace(/[/\\:*?"<>|]/g, '_')
        .replace(/_{2,}/g, '_')
        .substring(0, 60);
    const sanitizedName = String(await getSanitizedFilename(renderedName)).trim();
    const baseName = sanitizedName || 'LTM';

    if (!Array.isArray(world_names) || !world_names.includes(baseName)) {
        return baseName;
    }

    for (let index = 2; index <= 999; index++) {
        const candidate = `${baseName} ${index}`;
        if (!world_names.includes(candidate)) {
            return candidate;
        }
    }

    return `${baseName} ${Date.now()}`;
}

function getSelectableLorebookNames() {
    return (Array.isArray(world_names) ? world_names : []).filter(name => !isReservedTemplateWorldName(name));
}

function formatLockedLorebookError(message, lorebookName) {
    return translate(message).replaceAll('{{lorebookName}}', lorebookName);
}

/** Returns the next available lorebook name using STMB's Auto-create rules. */
export async function suggestStmbLorebookName(template) {
    return await generateAutoLorebookName(template);
}

async function autoCreateAndBindLorebook(lorebookNameTemplate, lorebookOrderDefaults = null) {
    const origin = buildStmbSceneContext();
    const originalMetadata = chat_metadata;
    const expectedBinding = originalMetadata[METADATA_KEY] ?? null;
    const expectedRevision = getChatSaveRevision();
    const current = () => originalMetadata === chat_metadata && getStmbChatKey(origin) === getStmbChatKey(buildStmbSceneContext());
    const generatedName = await generateAutoLorebookName(lorebookNameTemplate);
    const result = await bindStmbLorebook({
        chatRef: origin.chatRef, name: generatedName, expectedBinding, expectedRevision, defaults: lorebookOrderDefaults,
    }, current, () => {
        if (!current() || (originalMetadata[METADATA_KEY] ?? null) !== expectedBinding) return false;
        originalMetadata[METADATA_KEY] = generatedName;
        return true;
    });
    if (current() && result.requiresChatReload) refreshAfterStmbSave(result.chat_revision);
    await updateWorldInfoList();
    if (current() && originalMetadata[METADATA_KEY] === generatedName) {
        document.querySelectorAll('.chat_lorebook_button').forEach(button => button.classList.add('world_set'));
    }
    return generatedName;
}

export async function getLorebookStats() {
    try {
        const context = getContext();
        const lorebookName = String(context?.chatMetadata?.[METADATA_KEY] || '').trim();

        if (!lorebookName) {
            return { valid: false, error: 'No lorebook bound to chat' };
        }

        const lorebookData = await loadWorldInfo(lorebookName);
        if (!lorebookData) {
            return { valid: false, error: 'Failed to load lorebook' };
        }

        return calculateLorebookStatsCore(lorebookName, lorebookData);
    } catch (error) {
        console.error('STMB lorebook stats failed', error);
        return { valid: false, error: String(error?.message || error) };
    }
}

export async function ensureResolvedLorebookName({
    manualMode = false,
    getManualLorebook = () => '',
    getLockedManualLorebook = () => '',
    setManualLorebook = async () => {},
    autoCreateLorebook = false,
    lorebookNameTemplate = 'LTM - {{char}} - {{chat}}',
    lorebookOrderDefaults = null,
    createContext = 'chat',
} = {}) {
    const retryText = manualMode
        ? 'After selecting a lorebook, retry memory generation.'
        : 'After selecting a lorebook in SillyTavern, retry memory generation.';
    const origin = chat_metadata;
    const allowCreate = !manualMode && Boolean(autoCreateLorebook);
    const lockedLorebookName = manualMode ? String(getLockedManualLorebook?.() || '').trim() : '';
    let lorebookName = manualMode
        ? lockedLorebookName || String(getManualLorebook?.() || '').trim()
        : String(chat_metadata[METADATA_KEY] || '').trim();
    let attempts = 0;

    while (attempts < 3) {
        attempts++;
        let reason = null;
        if (!lorebookName) {
            reason = 'unassigned';
        } else if (!Array.isArray(world_names) || !world_names.includes(lorebookName) || isReservedTemplateWorldName(lorebookName)) {
            reason = 'missing';
        }

        if (reason) {
            if (lockedLorebookName) {
                throw new StmbLorebookHandledError(formatLockedLorebookError('The locked Memory Book "{{lorebookName}}" no longer exists. Unlock this character and choose a valid Memory Book.', lockedLorebookName));
            }
            const recovery = await showLorebookRecoveryPopup({
                manualMode,
                lorebookName,
                allowCreate,
                hasExistingLorebooks: getSelectableLorebookNames().length > 0,
                retryText,
                reason,
            });

            if (origin !== chat_metadata) throw new StmbLorebookHandledError();
            if (recovery.action === 'create' && allowCreate) {
                lorebookName = await autoCreateAndBindLorebook(lorebookNameTemplate, lorebookOrderDefaults);
                continue;
            }

            if (recovery.action === 'select') {
                if (manualMode) {
                    const selected = await showLorebookPickerPopup(getSelectableLorebookNames(), {
                        title: 'Select Lorebook',
                        emptyMessage: 'No existing lorebooks are available.',
                    });
                    if (selected && origin === chat_metadata) {
                        await setManualLorebook(selected, { createContext });
                    }
                } else {
                    await assignLorebookToChat({ altKey: false });
                }
            }

            throw new StmbLorebookHandledError();
        }

        const lorebookData = await loadWorldInfo(lorebookName);
        if (lorebookData) {
            return lorebookName;
        }

        if (lockedLorebookName) {
            throw new StmbLorebookHandledError(formatLockedLorebookError('The locked Memory Book "{{lorebookName}}" could not be loaded. Unlock this character and choose a valid Memory Book.', lockedLorebookName));
        }

        const recovery = await showLorebookRecoveryPopup({
            manualMode,
            lorebookName,
            allowCreate,
            hasExistingLorebooks: getSelectableLorebookNames().length > 0,
            retryText,
            reason: 'loadFailed',
        });

        if (origin !== chat_metadata) throw new StmbLorebookHandledError();
        if (recovery.action === 'create' && allowCreate) {
            lorebookName = await autoCreateAndBindLorebook(lorebookNameTemplate, lorebookOrderDefaults);
            continue;
        }

        if (recovery.action === 'select') {
            if (manualMode) {
                const selected = await showLorebookPickerPopup(getSelectableLorebookNames(), {
                    title: 'Select Lorebook',
                    emptyMessage: 'No existing lorebooks are available.',
                });
                if (selected && origin === chat_metadata) {
                    await setManualLorebook(selected, { createContext });
                }
            } else {
                await assignLorebookToChat({ altKey: false });
            }
        }

        throw new StmbLorebookHandledError();
    }

    throw new Error('Lorebook recovery failed.');
}
