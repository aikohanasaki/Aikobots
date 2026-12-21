import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { chromium } from 'playwright';
import { resolveSystemChromiumPath } from '../scripts/browser-path.mjs';
import { conflictingEpubRanges, epubMemoryRanges } from '../public/scripts/epub-memory.js';

test('EPUB checks inclusive overlaps, nested ranges, duplicate starts and unresolved anchors', () => {
    const entries = [[0, 8], [1, 2], [3, 5], [8, 9], [10, 11], [12, 13], [12, 13]].map(([STMB_start, STMB_end], i) =>
        ({ stmemorybooks:true, STMB_memoryNumber:i + 1, STMB_start, STMB_end }));
    entries.push({ ...entries[4], STMB_memoryNumber:8, STMB_startUuid:'missing', STMB_endUuid:'missing' });
    const ranges = epubMemoryRanges(entries, [], 'test');
    const conflicts = conflictingEpubRanges(ranges, 14);
    assert.deepEqual([...conflicts].map(range => range.number).sort(), [1, 2, 3, 4, 6, 7, 8]);
});

test('EPUB serializes chapters, Unicode, nesting, visibility and metadata', async () => {
    const browser = await chromium.launch({ executablePath: resolveSystemChromiumPath() || undefined });
    try {
        const page = await browser.newPage();
        await page.route('http://epub.test/', route => route.fulfill({body:'<html><body></body></html>',contentType:'text/html'}));
        await page.goto('http://epub.test/');
        for (const path of ['node_modules/dompurify/dist/purify.js','node_modules/@adobe/css-tools/dist/umd/adobe-css-tools.js','public/lib/jszip.min.js']) await page.addScriptTag({path});
        const source = await fs.readFile(new URL('../public/scripts/epub-export.js',import.meta.url),'utf8');
        await page.addScriptTag({content:'const css = cssTools;\n'+source.replace(/^import .*;\r?\n/m,'').replace(/^export /gm,'')});
        const app = await fs.readFile(new URL('../public/script.js',import.meta.url),'utf8');
        const start = app.indexOf('async function epubCover(');
        await page.addScriptTag({content:app.slice(start,app.indexOf('/**',start))});
        const result = await page.evaluate(async () => {
            function portrait(color) {
                const canvas=document.createElement('canvas');
                canvas.width=canvas.height=8;
                const ctx=canvas.getContext('2d');
                ctx.fillStyle=color;
                ctx.fillRect(0,0,8,8);
                return canvas.toDataURL('image/png');
            }
            const cover = await epubCover([portrait('red'),portrait('blue')],true);
            const bitmap = await createImageBitmap(cover);
            const coverCanvas=document.createElement('canvas');
            coverCanvas.width=bitmap.width; coverCanvas.height=bitmap.height;
            const coverCtx=coverCanvas.getContext('2d');
            coverCtx.drawImage(bitmap,0,0);
            const pixels=[...coverCtx.getImageData(400,800,1,1).data,...coverCtx.getImageData(1200,800,1,1).data];
            bitmap.close();
            const png = document.createElement('canvas').toDataURL('image/png');
            const blob = await generateEpub({
                messages:[{mes:'<style>.conceal{display:none}</style><span>Before<div>Block</div>After</span><li>Item</li><ul>Loose text<li>Item</li></ul><table>Loose text<tr>More text<td>Cell</td></tr></table><think>secret</think><p style="display:none">hidden</p><p class="conceal">stylesheet-hidden</p>😀 &amp; \u0000 \ud800<img src="'+png+'"><img src="https://outside.invalid/secret.png" alt="Unavailable image">'},{mes:'Second'}],
                settings:{...EPUB_DEFAULTS,avatars:false,messages:1},
                title:'A & B 😀', author:'Author', language:'en', cover:await (await fetch(png)).blob(), format:x=>x, avatar:()=>null, chapterLabel:n=>'Chapter '+n,
            });
            const zip = await JSZip.loadAsync(await blob.arrayBuffer());
            const first = await zip.file('EPUB/text/chapter-1-1.xhtml').async('string');
            const opf = await zip.file('EPUB/content.opf').async('string');
            const nav = await zip.file('EPUB/nav.xhtml').async('string');
            const boundaryBooks = [];
            for (const strategy of ['words','bookmarks','memory']) {
                const book = await generateEpub({
                    messages:[{mes:'one two three'},{mes:'four five six'},{mes:'seven'}],
                    settings:{...EPUB_DEFAULTS,avatars:false,strategy,words:2},
                    boundaries:strategy === 'words' ? [] : [{index:0,title:' ... '},{index:1,title:'Same'},{index:2,title:'Same'}],
                    title:'Title',author:'',language:'en',format:x=>x,avatar:()=>null,chapterLabel:n=>'Chapter '+n,
                });
                const packed = await JSZip.loadAsync(await book.arrayBuffer());
                boundaryBooks.push({nav:await packed.file('EPUB/nav.xhtml').async('string'),bytes:Array.from(new Uint8Array(await book.arrayBuffer()))});
            }
            const minimal = {...EPUB_DEFAULTS,speaker:false,timestamps:false,avatars:false,numbers:false,borders:false};
            for (let mask = 0; mask < 32; mask++) {
                const flags = ['speaker','timestamps','avatars','numbers','borders'];
                const config = {...minimal};
                flags.forEach((flag,i)=>config[flag]=Boolean(mask & (1<<i)));
                const book = await generateEpub({messages:[{mes:'Text',name:'Speaker',send_date:'Date'}],settings:config,title:'Flags',author:'',language:'en',format:x=>x,avatar:()=>png,chapterLabel:n=>'Chapter '+n});
                const packed = await JSZip.loadAsync(await book.arrayBuffer());
                const doc = new DOMParser().parseFromString(await packed.file('EPUB/text/chapter-1-1.xhtml').async('string'),'application/xml');
                const selectors = ['.message-speaker','.message-timestamp','.message-avatar','.message-number','.message-border'];
                for (const [i,selector] of selectors.entries()) {
                    if (Boolean(doc.querySelector(selector)) !== config[flags[i]]) throw new Error('Incorrect formatting preference');
                }
            }
            const longBook = await generateEpub({
                messages:Array.from({length:10000},(_,i)=>({mes:'Message '+i})),
                settings:minimal,title:'Long synthetic chat',author:'',language:'en',format:x=>x,avatar:()=>null,chapterLabel:n=>'Chapter '+n,
            });
            const longZip = await JSZip.loadAsync(await longBook.arrayBuffer());
            const chapterPaths = Object.keys(longZip.files).filter(name=>/^EPUB\/text\/chapter-/.test(name));
            let next = 0;
            for (const name of chapterPaths) {
                const doc = new DOMParser().parseFromString(await longZip.file(name).async('string'),'application/xml');
                for (const element of doc.querySelectorAll('.message-text')) {
                    if (element.textContent !== 'Message '+next++) throw new Error('Incorrect message order');
                }
            }
            return {first,opf,nav,boundaryBooks,next,pixels,mimetype:await zip.file('mimetype').async('string'),bytes:Array.from(new Uint8Array(await blob.arrayBuffer()))};
        });
        assert.equal(result.mimetype,'application/epub+zip');
        assert.equal(result.next,10000);
        assert.deepEqual(result.pixels,[255,0,0,255,0,0,255,255]);
        assert.match(result.first,/Before.*Block.*After/s);
        assert.match(result.first,/😀/);
        assert.match(result.first,/<img[^>]*alt=""/);
        assert.match(result.first,/Unavailable image/);
        assert.doesNotMatch(result.first,/outside\.invalid/);
        assert.doesNotMatch(result.first,/secret|hidden|\u0000/);
        assert.match(result.opf,/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z/);
        assert.match(result.nav,/chapter-2-1.xhtml/);
        assert.match(result.boundaryBooks[0].nav,/Chapter 3/);
        for (const book of result.boundaryBooks.slice(1)) {
            assert.match(book.nav,/Chapter 1/);
            assert.match(book.nav,/Same \(2\)/);
        }
        if (process.env.EPUB_TEST_OUTPUT) {
            await fs.mkdir(process.env.EPUB_TEST_OUTPUT,{recursive:true});
            for (const [index,book] of [result,...result.boundaryBooks].entries()) {
                await fs.writeFile(path.join(process.env.EPUB_TEST_OUTPUT,'synthetic-'+index+'.epub'),Buffer.from(book.bytes));
            }
        }
        if (process.env.EPUBCHECK_REQUIRED === '1') {
            const executable = process.env.EPUBCHECK_JAR ? 'java' : 'epubcheck';
            const prefix = process.env.EPUBCHECK_JAR ? ['-jar',process.env.EPUBCHECK_JAR] : [];
            const version = spawnSync(executable,[...prefix,'--version'],{encoding:'utf8'});
            assert.ifError(version.error);
            assert.match(version.stdout + version.stderr,/\bv?5\.4\.0\b/,'Use EPUBCheck 5.4.0');
            const dir = await fs.mkdtemp(path.join(os.tmpdir(),'aikobots-epub-'));
            try {
                for (const [index,book] of [result,...result.boundaryBooks].entries()) {
                    const file = path.join(dir,'synthetic-'+index+'.epub');
                    await fs.writeFile(file, Buffer.from(book.bytes));
                    const args = [...prefix,file,'--failonwarnings'];
                    const check = spawnSync(executable,args,{encoding:'utf8'});
                    assert.ifError(check.error);
                    assert.equal(check.status,0,check.stdout + check.stderr);
                }
            } finally { await fs.rm(dir,{recursive:true,force:true}); }
        }
    } finally { await browser.close(); }
});

test('EPUB retries an interrupted chat read once and reports failed steps without exception details', async () => {
    const browser = await chromium.launch({ executablePath: resolveSystemChromiumPath() || undefined });
    try {
        const page = await browser.newPage();
        await page.route('http://epub.test/', route => route.fulfill({contentType:'text/html',body:'<body></body>'}));
        await page.goto('http://epub.test/');
        let reads = 0;
        await page.route('http://epub.test/api/chats/get', route => {
            reads++;
            if (reads <= 3) return route.abort('connectionreset');
            if (reads === 4) return route.fulfill({json:[{chat_metadata:{world_info:'Synthetic'}},{mes:'Test'}]});
            return route.fulfill({status:403});
        });
        for (const path of ['public/lib/jquery-3.5.1.min.js','node_modules/@adobe/css-tools/dist/umd/adobe-css-tools.js','public/lib/jszip.min.js']) await page.addScriptTag({path});
        const source = await fs.readFile(new URL('../public/scripts/epub-export.js',import.meta.url),'utf8');
        const app = await fs.readFile(new URL('../public/script.js',import.meta.url),'utf8');
        const start = app.indexOf('async function exportManageChatsEpub(');
        await page.addScriptTag({content:app.slice(app.indexOf('async function fetchManageChatsHtmlExportMessages('),app.indexOf('async function buildManageChatsHtmlExport('))});
        await page.addScriptTag({content:'const css = cssTools;\n'+source.replace(/^import .*;\r?\n/m,'').replace(/^export /gm,'')});
        await page.addScriptTag({content:app.slice(start,app.indexOf('async function exportManageChatsChatAsHtml(',start))});
        const errors = await page.evaluate(async () => {
            const errors = [];
            const fail = () => { throw new TypeError('Failed to fetch synthetic detail'); };
            const empty = () => '';
            Object.assign(window, {
                t: strings => strings[0], name1:'User', user_avatar:'', getUserAvatar:empty,
                getManageChatsOwnerDetails:() => ({ownerContext:{}}), getManageChatsHtmlDirectCharacterAvatar:empty,
                getRequestHeaders:() => ({}), delay:async () => {},
                getManageChatsHtmlFallbackAvatar:empty, epubCover:empty, getCurrentLocale:() => 'en',
                power_user:{epub:{strategy:'memory'}}, getSecureWorldNames:() => [],
                POPUP_TYPE:{CONFIRM:1}, POPUP_RESULT:{AFFIRMATIVE:1,CUSTOM1:2},
                Popup:class { dlg = document.createElement('dialog'); show() { return 1; } },
                toastr:{info:() => null,error:message => errors.push(message)}, showLoader:empty,
                formatManageChatsHtmlText:fail,
            });
            const run = () => exportManageChatsEpub({},'test.sqlite');
            try { await run(); } catch (error) { errors.push(error.message); }
            window.epubBoundaries = fail;
            await run();
            try { await run(); } catch (error) { errors.push(error.message); }
            window.fetchManageChatsHtmlExportMessages = () => [{chat_metadata:{world_info:'Synthetic'}},{mes:'Test'}];
            window.epubBoundaries = () => [{index:0,title:'Test'}];
            await run();
            window.JSZip = class { constructor() { fail(); } };
            await run();
            return errors;
        });
        assert.equal(reads,5);
        assert.deepEqual(errors, [
            'Could not load the chat for ePub export. Check your connection and try again.',
            'Could not create ePub chapters from the attached Memory Book. Try splitting by message count.',
            'Could not load the chat for ePub export. Check your connection and try again.',
            'Could not format the chat as ePub chapters.',
            'Could not load the ZIP library for ePub export. Reload the page and try again.',
        ]);
    } finally { await browser.close(); }
});

test('EPUB popup buttons retain readable labels at desktop and phone widths', async () => {
    const browser = await chromium.launch({ executablePath: resolveSystemChromiumPath() || undefined });
    try {
        const page = await browser.newPage();
        const html = await fs.readFile(new URL('../public/index.html',import.meta.url),'utf8');
        const template = html.match(/<template id="popup_template"[\s\S]*?<\/template>/)[0];
        await page.setContent(template);
        await page.addStyleTag({path:'public/style.css'});
        await page.addStyleTag({path:'public/css/popup.css'});
        await page.evaluate(() => {
            const dialog = document.querySelector('#popup_template').content.firstElementChild.cloneNode(true);
            dialog.classList.add('epub-export-dialog','wide_dialogue_popup');
            dialog.querySelector('.popup-crop-wrap').remove();
            dialog.querySelector('.popup-input').remove();
            dialog.querySelector('.popup-content').replaceChildren();
            const actions = document.createElement('div');
            actions.className = 'epub-actions flex-container';
            dialog.querySelector('.popup-content').append(actions);
            for (let i=0;i<4;i++) {
                const button=document.createElement('button');
                button.className='menu_button menu_button_icon';
                actions.append(button);
            }
            const custom=document.createElement('div');
            custom.className='menu_button popup-button-custom';
            dialog.querySelector('.popup-controls').prepend(custom);
            document.body.append(dialog);
            dialog.showModal();
        });
        const keys=['Upload Cover','Choose from Gallery','Restore Default Cover','Remove Cover','Customize ePub Settings','Download ePub','Cancel'];
        for (const lang of ['en','de-de','fr-fr','ja-jp','pt-pt','ru-ru']) {
            const locale=JSON.parse(await fs.readFile(new URL('../public/locales/'+lang+'.json',import.meta.url),'utf8'));
            for (const width of [360,1280]) {
                await page.setViewportSize({width,height:800});
                const result=await page.evaluate(labels=>{
                    const buttons=[...document.querySelectorAll('.epub-actions button,.popup-controls .menu_button')];
                    buttons.forEach((button,i)=>button.textContent=labels[i]);
                    return buttons.map(button=>{
                        const bounds=button.getBoundingClientRect();
                        const range=document.createRange();
                        range.selectNodeContents(button);
                        return {fits:bounds.left>=0 && bounds.right<=innerWidth && button.scrollWidth<=button.clientWidth+1,lines:range.getClientRects().length};
                    });
                },keys.map(key=>locale[key]||key));
                assert.ok(result.every(button=>button.fits && button.lines<=2),lang+' at '+width);
            }
        }
    } finally { await browser.close(); }
});
