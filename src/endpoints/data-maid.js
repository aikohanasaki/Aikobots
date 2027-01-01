import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import mime from 'mime-types';
import { getSettingsBackupFilePrefix } from './settings.js';
import { CHAT_BACKUPS_PREFIX, getDeduplicatedChatHistoryFileNames, getLogicalChatData, isHeadChatFile } from './chats.js';
import { tryParse } from '../util.js';
import { SETTINGS_FILE } from '../constants.js';
import { assertResolvedChatInventory } from '../chat-paths.js';
import { assertChatStorage, deleteChatStorageCompanions, withChatSaveLock } from '../chat-storage.js';
import { exportDatabaseFile } from '../sqlite-manager.js';
import { advanceDataMaidScan, finalizeDataMaidScan, getDataMaidScanPaths, hashDataMaidReference } from '../data-maid-scan.js';
import {
    deleteUnboundUserLorebooks,
    listUnboundUserLorebooks,
    LorebookCleanupConflictError,
} from '../lorebook-cleanup.js';

const sha256 = str => crypto.createHash('sha256').update(str).digest('hex');
const LAYOUT_ASSET_ROUTE_PREFIX = '/api/layouts/assets/file/';
const LAYOUT_ASSET_EXTENSIONS = new Set(['.png', '.webp']);
const LAYOUT_ASSET_REFERENCE_PATTERN = new RegExp(`${LAYOUT_ASSET_ROUTE_PREFIX.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^?#)'"]+)`, 'g');


const normalizeComparablePath = filePath => process.platform === 'win32'
    ? path.normalize(filePath).toLowerCase()
    : path.normalize(filePath);
const resolveComparablePath = async filePath => {
    try {
        return normalizeComparablePath(await fs.promises.realpath(filePath));
    } catch {
        return normalizeComparablePath(path.resolve(filePath));
    }
};
const isPathInAllowedDirectories = async (directories, filePath) => {
    const resolvedFilePath = await resolveComparablePath(filePath);
    const uniqueDirectories = [...new Set(Object.values(directories).filter(Boolean))];

    for (const directory of uniqueDirectories) {
        const resolvedDirectory = await resolveComparablePath(directory);
        const relativePath = path.relative(resolvedDirectory, resolvedFilePath);

        if (!relativePath || (!relativePath.startsWith('..') && !path.isAbsolute(relativePath))) {
            return true;
        }
    }

    return false;
};
const buildTokenPathsFromReport = report => Object.entries(report)
    .filter(([, value]) => Array.isArray(value))
    .flatMap(([category, filePaths]) => filePaths.map(filePath => {
        const isLorebook = category === 'lorebooks';
        const stat = isLorebook && fs.existsSync(filePath) ? fs.statSync(filePath) : null;
        return {
            path: filePath,
            category,
            hash: sha256(filePath),
            kind: isLorebook ? 'lorebook' : 'file',
            name: isLorebook ? path.parse(filePath).name : undefined,
            size: stat?.size,
            mtimeMs: stat?.mtimeMs,
        };
    }));
const getAuthorizedPathsForUser = async (user, token, { includeLorebookConflicts = false } = {}) => {
    if (typeof token === 'string' && token.startsWith('scan-')) {
        return await getDataMaidScanPaths(user, token);
    }
    const tokenEntry = DataMaidService.TOKENS.get(token);

    if (tokenEntry) {
        return tokenEntry.handle === user.profile.handle ? tokenEntry.paths : null;
    }

    console.warn('[Data Maid] Token not found in memory; regenerating report for authorization fallback.');
    const dataMaid = new DataMaidService(user.profile.handle, user.directories);
    const rawReport = await dataMaid.generateReport();
    const authorizedPaths = buildTokenPathsFromReport(rawReport);
    if (includeLorebookConflicts && fs.existsSync(user.directories.worlds)) {
        const authorizedHashes = new Set(authorizedPaths.map(entry => entry.hash));
        for (const entry of fs.readdirSync(user.directories.worlds, { withFileTypes: true })) {
            if (!entry.isFile() || path.extname(entry.name).toLowerCase() !== '.json') continue;
            const filePath = path.join(user.directories.worlds, entry.name);
            const hash = sha256(filePath);
            if (!authorizedHashes.has(hash)) authorizedPaths.push({ path: filePath, hash, kind: 'lorebook-conflict' });
        }
    }
    return authorizedPaths;
};

/**
 * @typedef {object} DataMaidRawReport
 * @property {string[]} images - List of loose user images
 * @property {string[]} files - List of loose user files
 * @property {string[]} chats - List of loose character chats
 * @property {string[]} groupChats - List of loose group chats
 * @property {string[]} avatarThumbnails - List of loose avatar thumbnails
 * @property {string[]} backgroundThumbnails - List of loose background thumbnails
 * @property {string[]} personaThumbnails - List of loose persona thumbnails
 * @property {string[]} layouts - List of custom layout CSS files
 * @property {string[]} layoutAssets - List of loose custom layout image assets
 * @property {string[]} chatBackups - List of chat backups
 * @property {string[]} settingsBackups - List of settings backups
 * @property {string[]} lorebooks - List of ordinary unbound lorebooks
 */

/**
 * @typedef {object} DataMaidSanitizedRecord - The entry excluding the sensitive paths.
 * @property {string} name - The name of the file.
 * @property {string} hash - The SHA-256 hash of the file path.
 * @property {string} [parent] - The name of the parent directory, if applicable.
 * @property {number} [size] - The size of the file in bytes, if available.
 * @property {number} [mtime] - The last modification time of the file, if available.
 */

/**
 * @typedef {object} DataMaidSanitizedReport - The report containing loose user data.
 * @property {DataMaidSanitizedRecord[]} images - List of sanitized loose user images
 * @property {DataMaidSanitizedRecord[]} files - List of sanitized loose user files
 * @property {DataMaidSanitizedRecord[]} chats - List of sanitized loose character chats
 * @property {DataMaidSanitizedRecord[]} groupChats - List of sanitized loose group chats
 * @property {DataMaidSanitizedRecord[]} avatarThumbnails - List of sanitized loose avatar thumbnails
 * @property {DataMaidSanitizedRecord[]} backgroundThumbnails - List of sanitized loose background thumbnails
 * @property {DataMaidSanitizedRecord[]} personaThumbnails - List of sanitized loose persona thumbnails
 * @property {DataMaidSanitizedRecord[]} layouts - List of sanitized custom layout CSS files
 * @property {DataMaidSanitizedRecord[]} layoutAssets - List of sanitized loose custom layout image assets
 * @property {DataMaidSanitizedRecord[]} chatBackups - List of sanitized chat backups
 * @property {DataMaidSanitizedRecord[]} settingsBackups - List of sanitized settings backups
 * @property {DataMaidSanitizedRecord[]} lorebooks - List of sanitized ordinary unbound lorebooks
 */

/**
 * @typedef {object} DataMaidMessage - The chat message object.
 * @property {DataMaidMessageExtra} [extra] - The extra data object.
 * @property {DataMaidChatMetadata} [chat_metadata] - The chat metadata object.
 */

/**
 * @typedef {object} DataMaidFile - The file object.
 * @property {string} url - The file URL
 */

/**
 * @typedef {object} DataMaidMedia - The media object.
 * @property {string} url - The media URL
 */

/**
 * @typedef {object} DataMaidChatMetadata - The chat metadata object.
 * @property {DataMaidFile[]} [attachments] - The array of attachments, if any.
 * @property {string[]} [chat_backgrounds] - The array of chat background image links, if any.
 */

/**
 * @typedef {object} DataMaidMessageExtra - The extra data object.
 * @property {string} [image] - The link to the image, if any - DEPRECATED, use `media` instead.
 * @property {string} [video] - The link to the video, if any - DEPRECATED, use `media` instead.
 * @property {string[]} [image_swipes] - The links to the image swipes, if any - DEPRECATED, use `media` instead.
 * @property {DataMaidMedia[]} [media] - The links to the media, if any.
 * @property {DataMaidFile} [file] - The file object, if any - DEPRECATED, use `files` instead.
 * @property {DataMaidFile[]} [files] - The array of file objects, if any.
 */

/**
 * @typedef {object} DataMaidTokenEntry
 * @property {string} handle - The user's handle or identifier.
 * @property {{path: string, hash: string, kind: 'file'|'lorebook', name?: string, size?: number, mtimeMs?: number}[]} paths - Authorized cleanup targets.
 */

/**
 * Service for detecting and managing loose user data files.
 * Helps identify orphaned files that are no longer referenced by the application.
 */
export class DataMaidService {
    /**
     * @type {Map<string, DataMaidTokenEntry>} Map clean-up tokens to user IDs
     */
    static TOKENS = new Map();

    /**
     * Creates a new DataMaidService instance for a specific user.
     * @param {string} handle - The user's handle.
     * @param {import('../users.js').UserDirectoryList} directories - List of user directories to scan for loose data.
     * @param {{images: string[], files: string[]}|null} references Completed batched media-reference hashes.
     */
    constructor(handle, directories, references = null) {
        this.handle = handle;
        this.directories = directories;
        this.user = { profile: { handle }, directories };
        this.unavailableCategories = [];
        this.references = references ? { images: new Set(references.images), files: new Set(references.files) } : null;
    }

    /**
     * Generates a report of loose user data.
     * @param {string|null} category Restrict collection to one category, or collect the full legacy report.
     * @returns {Promise<DataMaidRawReport>} A report containing lists of loose user data.
     */
    async generateReport(category = null) {
        /** @type {DataMaidRawReport} */
        const report = {
            images: !category || category === 'images' ? await this.#collectImages() : [],
            files: !category || category === 'files' ? await this.#collectFiles() : [],
            chats: !category || category === 'chats' ? await this.#collectChats() : [],
            groupChats: !category || category === 'groupChats' ? await this.#collectGroupChats() : [],
            avatarThumbnails: !category || category === 'avatarThumbnails' ? await this.#collectAvatarThumbnails() : [],
            backgroundThumbnails: !category || category === 'backgroundThumbnails' ? await this.#collectBackgroundThumbnails() : [],
            personaThumbnails: !category || category === 'personaThumbnails' ? await this.#collectPersonaThumbnails() : [],
            layouts: !category || category === 'layouts' ? await this.#collectLayouts() : [],
            layoutAssets: !category || category === 'layoutAssets' ? await this.#collectLayoutAssets() : [],
            chatBackups: !category || category === 'chatBackups' ? await this.#collectChatBackups() : [],
            settingsBackups: !category || category === 'settingsBackups' ? await this.#collectSettingsBackups() : [],
            lorebooks: !category || category === 'lorebooks' ? await this.#collectLorebooks() : [],
        };

        try {
            assertResolvedChatInventory(this.directories);
        } catch {
            for (const key of ['images', 'files', 'lorebooks', 'chats', 'groupChats']) {
                report[key] = [];
                if (!this.unavailableCategories.includes(key)) this.unavailableCategories.push(key);
            }
        }
        return report;
    }

    /**
     * Sanitizes a record by hashing the file name and removing sensitive information.
     * Additionally, adds metadata like size and modification time.
     * @param {string} name The file or directory name to sanitize.
     * @param {boolean} withParent If the model should include the parent directory name.
     * @returns {Promise<DataMaidSanitizedRecord>} A sanitized record with the file name, hash, parent directory name, size, and modification time.
     */
    async #sanitizeRecord(name, withParent) {
        const stat = fs.existsSync(name) ? await fs.promises.stat(name) : null;
        return {
            name: path.basename(name),
            hash: sha256(name),
            parent: withParent ? path.basename(path.dirname(name)) : void 0,
            size: stat?.size || 0,
            mtime: stat?.mtimeMs || 0,
        };
    }

    /**
     * Sanitizes the report by hashing the file paths and removing sensitive information.
     * @param {DataMaidRawReport} report - The raw report containing loose user data.
     * @returns {Promise<DataMaidSanitizedReport>} A sanitized report with sensitive paths removed.
     */
    async sanitizeReport(report) {
        const sanitizedReport = {
            images: await Promise.all(report.images.map(i => this.#sanitizeRecord(i, true))),
            files: await Promise.all(report.files.map(i => this.#sanitizeRecord(i, false))),
            chats: await Promise.all(report.chats.map(i => this.#sanitizeRecord(i, true))),
            groupChats: await Promise.all(report.groupChats.map(i => this.#sanitizeRecord(i, false))),
            avatarThumbnails: await Promise.all(report.avatarThumbnails.map(i => this.#sanitizeRecord(i, false))),
            backgroundThumbnails: await Promise.all(report.backgroundThumbnails.map(i => this.#sanitizeRecord(i, false))),
            personaThumbnails: await Promise.all(report.personaThumbnails.map(i => this.#sanitizeRecord(i, false))),
            layouts: await Promise.all(report.layouts.map(i => this.#sanitizeRecord(i, false))),
            layoutAssets: await Promise.all(report.layoutAssets.map(i => this.#sanitizeRecord(i, false))),
            chatBackups: await Promise.all(report.chatBackups.map(i => this.#sanitizeRecord(i, false))),
            settingsBackups: await Promise.all(report.settingsBackups.map(i => this.#sanitizeRecord(i, false))),
            lorebooks: await Promise.all(report.lorebooks.map(i => this.#sanitizeRecord(i, false))),
        };

        return sanitizedReport;
    }

    /** Collects ordinary lorebooks with no known durable references, failing the category closed. */
    async #collectLorebooks() {
        try {
            return (await listUnboundUserLorebooks(this.user)).map(item => item.path);
        } catch {
            this.unavailableCategories.push('lorebooks');
            console.error('[Data Maid] Lorebook cleanup scan is unavailable because a reference source could not be read.');
            return [];
        }
    }

    /**
     * Collects loose user images from the provided directories.
     * Images are considered loose if they exist in the user images directory
     * but are not referenced in any chat messages.
     * @returns {Promise<string[]>} List of paths to loose user images
     */
    async #collectImages() {
        const result = [];

        try {
            const messages = this.references ? [] : await this.#parseAllChats(x => !!x?.extra?.image || !!x?.extra?.video || Array.isArray(x?.extra?.image_swipes) || Array.isArray(x?.extra?.media));
            const knownImages = new Set();
            for (const message of messages) {
                if (message?.extra?.image) {
                    knownImages.add(message.extra.image);
                }
                if (message?.extra?.video) {
                    knownImages.add(message.extra.video);
                }
                if (Array.isArray(message?.extra?.image_swipes)) {
                    for (const swipe of message.extra.image_swipes) {
                        knownImages.add(swipe);
                    }
                }
                if (Array.isArray(message?.extra?.media)) {
                    for (const media of message.extra.media) {
                        if (media?.url) {
                            knownImages.add(media.url);
                        }
                    }
                }
            }
            const metadata = this.references ? [] : await this.#parseAllMetadata(x => Array.isArray(x?.chat_backgrounds) && x.chat_backgrounds.length > 0);
            for (const meta of metadata) {
                if (Array.isArray(meta?.chat_backgrounds)) {
                    for (const background of meta.chat_backgrounds) {
                        if (background) {
                            knownImages.add(background);
                        }
                    }
                }
            }
            const knownImageFullPaths = new Set();
            knownImages.forEach(image => {
                if (image.startsWith('http') || image.startsWith('data:')) {
                    return; // Skip URLs and data URIs
                }
                knownImageFullPaths.add(path.normalize(path.join(this.directories.root, image)));
            });
            const images = await fs.promises.readdir(this.directories.userImages, { withFileTypes: true });
            for (const dirent of images) {
                const direntPath = path.join(dirent.parentPath, dirent.name);
                if (dirent.isFile() && !knownImageFullPaths.has(direntPath) && !this.references?.images.has(hashDataMaidReference(direntPath))) {
                    result.push(direntPath);
                }
                if (dirent.isDirectory()) {
                    const subdirFiles = await fs.promises.readdir(direntPath, { withFileTypes: true });
                    for (const file of subdirFiles) {
                        const subdirFilePath = path.join(direntPath, file.name);
                        if (file.isFile() && !knownImageFullPaths.has(subdirFilePath) && !this.references?.images.has(hashDataMaidReference(subdirFilePath))) {
                            result.push(subdirFilePath);
                        }
                    }
                }
            }
        } catch (error) {
            {
                this.unavailableCategories.push('images');
                return [];
            }
            console.error('[Data Maid] Error collecting user images:', error);
        }

        return result;
    }

    /**
     * Collects loose user files from the provided directories.
     * Files are considered loose if they exist in the files directory
     * but are not referenced in chat messages, metadata, or settings.
     * @returns {Promise<string[]>} List of paths to loose user files
     */
    async #collectFiles() {
        const result = [];

        try {
            const messages = this.references ? [] : await this.#parseAllChats(x => !!x?.extra?.file?.url || (Array.isArray(x?.extra?.files) && x.extra.files.length > 0));
            const knownFiles = new Set();
            for (const message of messages) {
                if (message?.extra?.file?.url) {
                    knownFiles.add(message.extra.file.url);
                }
                if (Array.isArray(message?.extra?.files)) {
                    for (const file of message.extra.files) {
                        if (file?.url) {
                            knownFiles.add(file.url);
                        }
                    }
                }
            }
            const metadata = this.references ? [] : await this.#parseAllMetadata(x => Array.isArray(x?.attachments) && x.attachments.length > 0);
            for (const meta of metadata) {
                if (Array.isArray(meta?.attachments)) {
                    for (const attachment of meta.attachments) {
                        if (attachment?.url) {
                            knownFiles.add(attachment.url);
                        }
                    }
                }
            }
            const pathToSettings = path.join(this.directories.root, SETTINGS_FILE);
            if (fs.existsSync(pathToSettings)) {
                try {
                    const settingsContent = await fs.promises.readFile(pathToSettings, 'utf-8');
                    const settings = this.references ? JSON.parse(settingsContent) : tryParse(settingsContent);
                    if (Array.isArray(settings?.extension_settings?.attachments)) {
                        for (const file of settings.extension_settings.attachments) {
                            if (file?.url) {
                                knownFiles.add(file.url);
                            }
                        }
                    }
                    if (typeof settings?.extension_settings?.character_attachments === 'object') {
                        for (const files of Object.values(settings.extension_settings.character_attachments)) {
                            if (!Array.isArray(files)) {
                                continue;
                            }
                            for (const file of files) {
                                if (file?.url) {
                                    knownFiles.add(file.url);
                                }
                            }
                        }
                    }
                } catch (error) {
                    if (this.references) throw new Error('Settings references unavailable');
                    console.error('[Data Maid] Error reading settings file:', error);
                }
            }
            const knownFileFullPaths = new Set();
            knownFiles.forEach(file => {
                knownFileFullPaths.add(path.normalize(path.join(this.directories.root, file)));
            });
            const files = await fs.promises.readdir(this.directories.files, { withFileTypes: true });
            for (const file of files) {
                const filePath = path.join(this.directories.files, file.name);
                if (file.isFile() && !knownFileFullPaths.has(filePath) && !this.references?.files.has(hashDataMaidReference(filePath))) {
                    result.push(filePath);
                }
            }
        } catch (error) {
            {
                this.unavailableCategories.push('files');
                return [];
            }
            console.error('[Data Maid] Error collecting user files:', error);
        }

        return result;
    }

    /**
     * Collects loose character chats from the provided directories.
     * Chat folders are considered loose if they don't have corresponding character files.
     * @returns {Promise<string[]>} List of paths to loose character chats
     */
    async #collectChats() {
        const result = [];

        try {
            const knownChatFolders = new Set();
            const characters = await fs.promises.readdir(this.directories.characters, { withFileTypes: true });
            for (const file of characters) {
                if (file.isFile() && path.parse(file.name).ext === '.png') {
                    knownChatFolders.add(file.name.replace('.png', ''));
                }
            }
            const chatFolders = await fs.promises.readdir(this.directories.chats, { withFileTypes: true });
            for (const folder of chatFolders) {
                if (folder.isDirectory() && !knownChatFolders.has(folder.name)) {
                    const chatFiles = await fs.promises.readdir(path.join(this.directories.chats, folder.name), { withFileTypes: true });
                    for (const file of chatFiles) {
                        if (file.isFile() && path.parse(file.name).ext === '.sqlite' && !isHeadChatFile(file.name)) {
                            result.push(path.join(this.directories.chats, folder.name, file.name));
                        }
                    }
                }
            }
        } catch (error) {
            console.error('[Data Maid] Error collecting character chats:', error);
        }

        return result;
    }

    /**
     * Collects loose group chats from the provided directories.
     * Group chat files are considered loose if they're not referenced by any group definition.
     * @returns {Promise<string[]>} List of paths to loose group chats
     */
    async #collectGroupChats() {
        const result = [];

        try {
            const groups = await fs.promises.readdir(this.directories.groups, { withFileTypes: true });
            const knownGroupChats = new Set();
            for (const file of groups) {
                if (file.isFile() && path.parse(file.name).ext === '.json') {
                    try {
                        const pathToFile = path.join(this.directories.groups, file.name);
                        const fileContent = await fs.promises.readFile(pathToFile, 'utf-8');
                        const groupData = tryParse(fileContent);
                        if (groupData?.chat_id) {
                            knownGroupChats.add(groupData.chat_id);
                        }
                        if (Array.isArray(groupData?.chats)) {
                            for (const chat of groupData.chats) {
                                knownGroupChats.add(chat);
                            }
                        }
                    } catch (error) {
                        console.error(`[Data Maid] Error parsing group chat file ${file.name}:`, error);
                    }
                }
            }
            const groupChats = await fs.promises.readdir(this.directories.groupChats, { withFileTypes: true });
            for (const file of groupChats) {
                if (file.isFile() && path.parse(file.name).ext === '.sqlite' && !isHeadChatFile(file.name)) {
                    if (!knownGroupChats.has(path.parse(file.name).name)) {
                        result.push(path.join(this.directories.groupChats, file.name));
                    }
                }
            }
        } catch (error) {
            console.error('[Data Maid] Error collecting group chats:', error);
        }

        return result;
    }

    /**
     * Collects loose avatar thumbnails from the provided directories.
     * @returns {Promise<string[]>} List of paths to loose avatar thumbnails
     */
    async #collectAvatarThumbnails() {
        const result = [];

        try {
            const knownAvatars = new Set();
            const avatars = await fs.promises.readdir(this.directories.characters, { withFileTypes: true });
            for (const file of avatars) {
                if (file.isFile()) {
                    knownAvatars.add(file.name);
                }
            }
            const avatarThumbnails = await fs.promises.readdir(this.directories.thumbnailsAvatar, { withFileTypes: true });
            for (const file of avatarThumbnails) {
                if (file.isFile() && !knownAvatars.has(file.name)) {
                    result.push(path.join(this.directories.thumbnailsAvatar, file.name));
                }
            }
        } catch (error) {
            console.error('[Data Maid] Error collecting avatar thumbnails:', error);
        }

        return result;
    }

    /**
     * Collects loose background thumbnails from the provided directories.
     * @returns {Promise<string[]>} List of paths to loose background thumbnails
     */
    async #collectBackgroundThumbnails() {
        const result = [];

        try {
            const knownBackgrounds = new Set();
            const backgrounds = await fs.promises.readdir(this.directories.backgrounds, { withFileTypes: true });
            for (const file of backgrounds) {
                if (file.isFile()) {
                    knownBackgrounds.add(file.name);
                }
            }
            const backgroundThumbnails = await fs.promises.readdir(this.directories.thumbnailsBg, { withFileTypes: true });
            for (const file of backgroundThumbnails) {
                if (file.isFile() && !knownBackgrounds.has(file.name)) {
                    result.push(path.join(this.directories.thumbnailsBg, file.name));
                }
            }
        } catch (error) {
            console.error('[Data Maid] Error collecting background thumbnails:', error);
        }

        return result;
    }

    /**
     * Collects loose persona thumbnails from the provided directories.
     * @returns {Promise<string[]>} List of paths to loose persona thumbnails
     */
    async #collectPersonaThumbnails() {
        const result = [];

        try {
            const knownPersonas = new Set();
            const personas = await fs.promises.readdir(this.directories.avatars, { withFileTypes: true });
            for (const file of personas) {
                if (file.isFile()) {
                    knownPersonas.add(file.name);
                }
            }
            const personaThumbnails = await fs.promises.readdir(this.directories.thumbnailsPersona, { withFileTypes: true });
            for (const file of personaThumbnails) {
                if (file.isFile() && !knownPersonas.has(file.name)) {
                    result.push(path.join(this.directories.thumbnailsPersona, file.name));
                }
            }
        } catch (error) {
            console.error('[Data Maid] Error collecting persona thumbnails:', error);
        }

        return result;
    }

    /**
     * Collects flat files from a directory by extension.
     * @param {string} directory Directory to scan.
     * @param {Set<string>} allowedExtensions Allowed lowercase file extensions.
     * @param {string} label Log label for collection errors.
     * @returns {Promise<string[]>} List of collected file paths.
     */
    async #collectFlatFiles(directory, allowedExtensions, label) {
        const result = [];

        try {
            const files = await fs.promises.readdir(directory, { withFileTypes: true });
            for (const file of files) {
                const filePath = path.join(directory, file.name);
                if (file.isFile() && allowedExtensions.has(path.extname(file.name).toLowerCase())) {
                    result.push(filePath);
                }
            }
        } catch (error) {
            console.error(`[Data Maid] Error collecting ${label}:`, error);
        }

        return result;
    }

    /**
     * Collects custom layout CSS files from the user's layouts directory.
     * @returns {Promise<string[]>} List of custom layout CSS file paths.
     */
    async #collectLayouts() {
        return this.#collectFlatFiles(this.directories.layouts, new Set(['.css']), 'custom layouts');
    }

    /**
     * Reads uploaded layout CSS files and extracts referenced layout image asset names.
     * @returns {Promise<Set<string>>} Layout image asset file names referenced by layout CSS.
     */
    async #collectReferencedLayoutAssets() {
        const referencedAssets = new Set();

        try {
            const layoutFiles = await this.#collectLayouts();
            for (const filePath of layoutFiles) {
                const cssText = await fs.promises.readFile(filePath, 'utf-8');
                for (const match of cssText.matchAll(LAYOUT_ASSET_REFERENCE_PATTERN)) {
                    try {
                        const filename = decodeURIComponent(match[1]);
                        if (filename && !filename.includes('/') && !filename.includes('\\')) {
                            referencedAssets.add(filename);
                        }
                    } catch {
                        // Ignore malformed percent-encoding; the upload validator rejects it for new layouts.
                    }
                }
            }
        } catch (error) {
            console.error('[Data Maid] Error reading custom layouts:', error);
        }

        return referencedAssets;
    }

    /**
     * Collects custom layout image assets that are not referenced by any custom layout CSS.
     * @returns {Promise<string[]>} List of loose custom layout image asset paths.
     */
    async #collectLayoutAssets() {
        const result = [];

        try {
            const referencedAssets = await this.#collectReferencedLayoutAssets();
            const files = await fs.promises.readdir(this.directories.layoutAssets, { withFileTypes: true });
            for (const file of files) {
                const filePath = path.join(this.directories.layoutAssets, file.name);
                if (file.isFile() && LAYOUT_ASSET_EXTENSIONS.has(path.extname(file.name).toLowerCase()) && !referencedAssets.has(file.name)) {
                    result.push(filePath);
                }
            }
        } catch (error) {
            console.error('[Data Maid] Error collecting loose custom layout image assets:', error);
        }

        return result;
    }

    /**
     * Collects chat backups from the provided directories.
     * @returns {Promise<string[]>} List of paths to chat backups
     */
    async #collectChatBackups() {
        const result = [];

        try {
            const prefix = CHAT_BACKUPS_PREFIX;
            const backups = await fs.promises.readdir(this.directories.backups, { withFileTypes: true });
            for (const file of backups) {
                if (file.isFile() && file.name.startsWith(prefix) && file.name.endsWith('.jsonl')) {
                    result.push(path.join(this.directories.backups, file.name));
                }
            }
        } catch (error) {
            console.error('[Data Maid] Error collecting chat backups:', error);
        }

        return result;
    }

    /**
     * Collects settings backups from the provided directories.
     * @returns {Promise<string[]>} List of paths to settings backups
     */
    async #collectSettingsBackups() {
        const result = [];

        try {
            const prefix = getSettingsBackupFilePrefix(this.handle);
            const backups = await fs.promises.readdir(this.directories.backups, { withFileTypes: true });
            for (const file of backups) {
                if (file.isFile() && file.name.startsWith(prefix)) {
                    result.push(path.join(this.directories.backups, file.name));
                }
            }
        } catch (error) {
            console.error('[Data Maid] Error collecting settings backups:', error);
        }

        return result;
    }

    /**
     * Parses all chat files and returns an array of chat messages.
     * Searches both individual character chats and group chats.
     * @param {function(DataMaidMessage): boolean} filterFn - Filter function to apply to each message.
     * @returns {Promise<DataMaidMessage[]>} Array of chat messages
     */
    async #parseAllChats(filterFn) {
        try {
            const allChats = [];

            const groupChats = await fs.promises.readdir(this.directories.groupChats, { withFileTypes: true });
            for (const fileName of getDeduplicatedChatHistoryFileNames(groupChats)) {
                const chatMessages = await this.#parseChatFile(path.join(this.directories.groupChats, fileName));
                allChats.push(...chatMessages.filter(filterFn));
            }

            const chatDirectories = await fs.promises.readdir(this.directories.chats, { withFileTypes: true });
            for (const directory of chatDirectories) {
                if (directory.isDirectory()) {
                    const chatFiles = await fs.promises.readdir(path.join(this.directories.chats, directory.name), { withFileTypes: true });
                    for (const fileName of getDeduplicatedChatHistoryFileNames(chatFiles)) {
                        const chatMessages = await this.#parseChatFile(path.join(this.directories.chats, directory.name, fileName));
                        allChats.push(...chatMessages.filter(filterFn));
                    }
                }
            }

            return allChats;
        } catch (error) {
            throw new Error('Chat references unavailable');
        }
    }

    /**
     * Parses all metadata from chat files and group definitions.
     * Extracts metadata from both active and historical chat data.
     * @param {function(DataMaidChatMetadata): boolean} filterFn - Filter function to apply to each metadata entry.
     * @returns {Promise<DataMaidChatMetadata[]>} Parsed chat metadata as an array.
     */
    async #parseAllMetadata(filterFn) {
        try {
            const allMetadata = [];

            const groupChats = await fs.promises.readdir(this.directories.groupChats, { withFileTypes: true });
            for (const fileName of getDeduplicatedChatHistoryFileNames(groupChats)) {
                const chatMessages = await this.#parseChatFile(path.join(this.directories.groupChats, fileName));
                const chatMetadata = chatMessages?.[0]?.chat_metadata;
                if (chatMetadata && filterFn(chatMetadata)) {
                    allMetadata.push(chatMetadata);
                }
            }

            const chatDirectories = await fs.promises.readdir(this.directories.chats, { withFileTypes: true });
            for (const directory of chatDirectories) {
                if (directory.isDirectory()) {
                    const chatFiles = await fs.promises.readdir(path.join(this.directories.chats, directory.name), { withFileTypes: true });
                    for (const fileName of getDeduplicatedChatHistoryFileNames(chatFiles)) {
                        const chatMessages = await this.#parseChatFile(path.join(this.directories.chats, directory.name, fileName));
                        const chatMetadata = chatMessages?.[0]?.chat_metadata;
                        if (chatMetadata && filterFn(chatMetadata)) {
                            allMetadata.push(chatMetadata);
                        }
                    }
                }
            }

            return allMetadata;
        } catch (error) {
            throw new Error('Chat references unavailable');
        }
    }

    /**
     * Parses a single chat file and returns an array of chat messages.
     * @param {string} filePath Path to the chat file to parse.
     * @returns {Promise<DataMaidMessage[]>} Parsed chat messages as an array.
     */
    async #parseChatFile(filePath) {
        try {
            const records = await getLogicalChatData(filePath);
            if (!records.length) throw new Error('Missing chat header');
            return records;
        } catch {
            throw new Error('Chat references unavailable');
        }
    }

    /**
     * Generates a unique token for the user to clean up their data.
     * Replaces any existing token for the same user.
     * @param {string} handle - The user's handle or identifier.
     * @param {DataMaidRawReport} report - The report containing loose user data.
     * @returns {string} A unique token.
     */
    static generateToken(handle, report) {
        // Remove any existing token for this user
        for (const [token, entry] of this.TOKENS.entries()) {
            if (entry.handle === handle) {
                this.TOKENS.delete(token);
            }
        }

        const token = crypto.randomBytes(32).toString('hex');
        const tokenEntry = {
            handle,
            paths: buildTokenPathsFromReport(report),
        };
        this.TOKENS.set(token, tokenEntry);
        return token;
    }
}

export const router = express.Router();

router.post('/report', async (req, res) => {
    try {
        if (!req.user || !req.user.directories) {
            return res.sendStatus(403);
        }

        if (req.body?.batched === true) {
            const categories = ['lorebooks', 'images', 'files', 'chats', 'groupChats', 'avatarThumbnails', 'backgroundThumbnails',
                'personaThumbnails', 'layouts', 'layoutAssets', 'chatBackups', 'settingsBackups'];
            const result = await advanceDataMaidScan(req.user, req.body.token, categories, async (category, references) => {
                const service = new DataMaidService(req.user.profile.handle, req.user.directories, references);
                const raw = await service.generateReport(category);
                const sanitized = await service.sanitizeReport(raw);
                return { paths: raw[category], report: sanitized[category], unavailable: service.unavailableCategories.includes(category) };
            }, buildTokenPathsFromReport);
            return result ? res.json(result) : res.sendStatus(409);
        }

        const dataMaid = new DataMaidService(req.user.profile.handle, req.user.directories);
        const rawReport = await dataMaid.generateReport();

        const report = await dataMaid.sanitizeReport(rawReport);
        const token = DataMaidService.generateToken(req.user.profile.handle, rawReport);

        return res.json({ report, token, unavailableCategories: dataMaid.unavailableCategories });
    } catch (error) {
        if (req.body?.batched === true) {
            console.error('[Data Maid] Batched scan could not be completed.');
            return res.sendStatus(500);
        }
        console.error('[Data Maid] Error generating data maid report:', error);
        return res.sendStatus(500);
    }
});

router.post('/finalize', async (req, res) => {
    try {
        if (!req.user || !req.user.directories) {
            return res.sendStatus(403);
        }

        if (!req.body.token) {
            return res.sendStatus(400);
        }

        const token = req.body.token.toString();
        if (token.startsWith('scan-')) {
            await finalizeDataMaidScan(req.user, token);
            return res.sendStatus(204);
        }
        const tokenEntry = DataMaidService.TOKENS.get(token);
        if (!tokenEntry) {
            return res.sendStatus(204);
        }

        if (tokenEntry.handle !== req.user.profile.handle) {
            return res.sendStatus(403);
        }

        // Remove the token after finalization
        DataMaidService.TOKENS.delete(token);
        return res.sendStatus(204);
    } catch (error) {
        console.error('[Data Maid] Error finalizing the token:', error);
        return res.sendStatus(500);
    }
});

router.get('/view', async (req, res) => {
    try {
        if (!req.user || !req.user.directories) {
            return res.sendStatus(403);
        }

        if (!req.query.token || !req.query.hash) {
            return res.sendStatus(400);
        }

        const token = req.query.token.toString();
        const hash = req.query.hash.toString();

        const authorizedPaths = await getAuthorizedPathsForUser(req.user, token);
        if (!authorizedPaths) {
            return res.sendStatus(403);
        }

        const fileEntry = authorizedPaths.find(entry => entry.hash === hash);
        if (!fileEntry) {
            return res.sendStatus(404);
        }

        if (!await isPathInAllowedDirectories(req.user.directories, fileEntry.path)) {
            console.warn('[Data Maid] Attempted access to a file outside of the user directories:', fileEntry.path);
            return res.sendStatus(403);
        }

        const pathToFile = fileEntry.path;
        if (fileEntry.category !== 'chatBackups' && /\.jsonl$/i.test(pathToFile)) return res.sendStatus(409);
        if (!fs.existsSync(pathToFile)) return res.sendStatus(404);


        const fileBuffer = path.extname(pathToFile).toLowerCase() === '.sqlite'
            ? await withChatSaveLock(pathToFile, async () => await exportDatabaseFile(pathToFile))
            : await fs.promises.readFile(pathToFile);
        const mimeType = mime.lookup(pathToFile) || 'text/plain';
        res.setHeader('Content-Type', mimeType);
        return res.send(fileBuffer);
    } catch (error) {
        console.error('[Data Maid] Error viewing file:', error);
        return res.sendStatus(500);
    }
});

router.post('/delete', async (req, res) => {
    try {
        if (!req.user || !req.user.directories) {
            return res.sendStatus(403);
        }

        const { token, hashes } = req.body;
        if (!token || !Array.isArray(hashes) || hashes.length === 0) {
            return res.sendStatus(400);
        }

        const authorizedPaths = await getAuthorizedPathsForUser(req.user, token, { includeLorebookConflicts: true });
        if (!authorizedPaths) {
            return res.sendStatus(403);
        }

        const fileEntries = hashes
            .map(hash => authorizedPaths.find(entry => entry.hash === hash))
            .filter(Boolean);
        if (fileEntries.length !== hashes.length) return res.status(409).send({ error: 'cleanup_conflict' });
        if (fileEntries.some(entry => !entry.category || ['images', 'files', 'chats', 'groupChats', 'lorebooks'].includes(entry.category))) {
            try {
                assertResolvedChatInventory(req.user.directories);
                for (const entry of fileEntries) {
                    if (['chats', 'groupChats'].includes(entry.category)) assertChatStorage(entry.path, true);
                }
            } catch {
                return res.status(409).send({ error: 'cleanup_conflict' });
            }
        }
        const kinds = new Set(fileEntries.map(entry => entry.kind || 'file'));
        if (kinds.has('lorebook-conflict')) {
            return res.status(409).json({ error: 'lorebook_cleanup_conflict' });
        }
        if (kinds.size > 1) {
            return res.sendStatus(400);
        }

        if (kinds.has('lorebook')) {
            if (fileEntries.length !== hashes.length) {
                return res.status(409).json({ error: 'lorebook_cleanup_conflict' });
            }
            for (const fileEntry of fileEntries) {
                if (!await isPathInAllowedDirectories(req.user.directories, fileEntry.path)) {
                    return res.sendStatus(403);
                }
                const stat = fs.existsSync(fileEntry.path) ? await fs.promises.stat(fileEntry.path) : null;
                if (!stat || stat.size !== fileEntry.size || stat.mtimeMs !== fileEntry.mtimeMs) {
                    return res.status(409).json({ error: 'lorebook_cleanup_conflict' });
                }
            }
            await deleteUnboundUserLorebooks(req.user, fileEntries.map(entry => entry.name));
            return res.sendStatus(204);
        }

        for (const fileEntry of fileEntries) {

            if (!await isPathInAllowedDirectories(req.user.directories, fileEntry.path)) {
                console.warn('[Data Maid] Attempted deletion of a file outside of the user directories:', fileEntry.path);
                continue;
            }

            const extension = path.extname(fileEntry.path).toLowerCase();
            if (extension === '.sqlite' && ['chats', 'groupChats'].includes(fileEntry.category)) {
                await withChatSaveLock(fileEntry.path, async () => deleteChatStorageCompanions(fileEntry.path));
            } else if (fileEntry.category === 'chatBackups') {
                await withChatSaveLock(fileEntry.path, async () => fs.promises.unlink(fileEntry.path));
            } else if (fs.existsSync(fileEntry.path)) {
                await fs.promises.unlink(fileEntry.path);
            }
        }

        return res.sendStatus(204);
    } catch (error) {
        if (error instanceof LorebookCleanupConflictError) {
            return res.status(409).json({ error: 'lorebook_cleanup_conflict' });
        }
        console.error('[Data Maid] Error deleting files:', error);
        return res.sendStatus(500);
    }
});
