import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

/** Exercises the real Manage Chats controls with synthetic summaries and existing row actions. */
export async function testManageChatsSorting(page) {
    await page.evaluate(async () => {
        const context = globalThis.SillyTavern.getContext();
        const response = await fetch('/api/characters/create', {
            method: 'POST', headers: context.getRequestHeaders(),
            body: JSON.stringify({ ch_name: 'Sorting Smoke', first_mes: 'Synthetic greeting.' }),
        });
        if (!response.ok) throw new Error('Could not create sorting smoke character');
        const avatar = await response.text();
        await context.getCharacters();
        const refreshed = globalThis.SillyTavern.getContext();
        await refreshed.selectCharacterById(refreshed.characters.findIndex(character => character.avatar === avatar));
        globalThis.SillyTavern.getContext().groups.push({ id: 'sorting-smoke', name: 'Sorting group', members: [avatar], chats: [], chat_id: '' });
    });
    const summaries = [
        { file_name: 'beta.sqlite', file_size: '1 KB', file_size_bytes: 1025, message_count: 2, last_mes: 200 },
        { file_name: 'Alpha.sqlite', file_size: '1 KB', file_size_bytes: 1024, message_count: 10, last_mes: 100 },
    ];
    let searches = 0;
    const searchHandler = route => { searches++; return route.fulfill({ json: summaries }); };
    const orphanHandler = route => route.fulfill({ json: [{
        orphan_key: 'Deleted Sorting', direct_chats: summaries,
        related_groups: [
            { id: 'sorting-smoke', name: 'First group', chats: summaries },
            { id: 'another-group', name: 'Second group', chats: summaries },
        ],
    }] });
    await page.route('**/api/chats/search', searchHandler);
    await page.route('**/api/chats/orphaned', orphanHandler);
    const names = () => page.locator('#select_chat_div .select_chat_block_filename').allTextContents();
    const field = page.locator('#manage_chats_sort_field');
    const direction = page.locator('#manage_chats_sort_direction');
    const open = async () => {
        await page.locator('#top_chat_bar_chat_manager').evaluate(button => button.click());
        await page.locator('#select_chat_div .select_chat_block').first().waitFor();
    };
    try {
        await open();
        assert.equal(await field.inputValue(), 'last_mes');
        assert.equal(await direction.inputValue(), 'desc');
        assert.deepEqual(await names(), ['beta.sqlite', 'Alpha.sqlite']);
        const memoryName = 'Synthetic EPUB memories';
        const firstUuid = '73466f19-9c3b-4c16-b855-50ea72ac5658';
        const secondUuid = 'e47da640-d075-434b-988d-c1ed5d0e1450';
        await page.evaluate(async ({memoryName,firstUuid,secondUuid}) => {
            const ctx = globalThis.SillyTavern.getContext();
            const headers = ctx.getRequestHeaders();
            const avatar_url = ctx.characters[ctx.characterId].avatar;
            const chat = [{chat_metadata:{world_info:memoryName}},
                {name:'Synthetic speaker',mes:'First message.',aikobots_message_uuid:firstUuid},
                {name:'Reader',is_user:true,mes:'Second message.',aikobots_message_uuid:secondUuid}];
            const saved = await fetch('/api/chats/save', {method:'POST', headers, body:JSON.stringify({
                avatar_url, file_name:'beta', chat, full_chat:true, saved_message_count:2, base_revision:0,
                operation_id:crypto.randomUUID(), save_session_id:crypto.randomUUID(),
            })});
            if (!saved.ok) throw new Error('Could not create synthetic EPUB chat');
            const entries={
                0:{uid:0,stmemorybooks:true,comment:'[001] - Beginning',content:'SYNTHETIC_PRIVATE_MEMORY_BODY',STMB_startUuid:firstUuid,STMB_endUuid:secondUuid},
                1:{uid:1,stmemorybooks:true,comment:'[002] - Ending',content:'SYNTHETIC_PRIVATE_MEMORY_BODY',STMB_startUuid:secondUuid,STMB_endUuid:secondUuid},
            };
            const response=await fetch('/api/worldinfo/edit',{method:'POST',headers,body:JSON.stringify({name:memoryName,data:{entries}})});
            if (!response.ok) throw new Error('Could not create synthetic Memory Book');
            const projected=await fetch('/api/worldinfo/get',{method:'POST',headers,body:JSON.stringify({name:memoryName,epub_chapters:true})});
            if (!projected.ok || (await projected.text()).includes('SYNTHETIC_PRIVATE_MEMORY_BODY')) throw new Error('Unexpected chapter projection');
        },{memoryName,firstUuid,secondUuid});
        {
            const exportButton = page.locator('#select_chat_div [data-format="epub"]').first();
            const popup=page.locator('.epub-export-dialog');
            const issues = page.locator('dialog[open]').filter({hasText:'Review memory ranges'});
            await exportButton.click();
            await popup.locator('select').last().selectOption('memory');
            await popup.locator('.popup-button-ok').click();
            await issues.locator('input').nth(1).fill('0');
            await issues.locator('.popup-button-cancel').click();
            if (!await exportButton.isVisible()) await open();
            await exportButton.click();
            await popup.waitFor();
            await popup.locator('input.text_pole').first().fill('Synthetic ePub');
            await popup.getByText('Customize ePub Settings',{exact:true}).click();
            await page.locator('#epub-return-export').waitFor();
            await page.locator('#epub-return-export').click();
            assert.equal(await popup.locator('input.text_pole').first().inputValue(),'Synthetic ePub');
            await popup.locator('select').last().selectOption('memory');
            const downloaded=page.waitForEvent('download');
            await popup.locator('.popup-button-ok').click();
            await issues.waitFor();
            assert.equal(await issues.locator('input').nth(1).inputValue(),'1');
            assert.deepEqual(await issues.locator('legend').allTextContents(), ['Memory #1','Memory #2']);
            assert.doesNotMatch(await issues.innerText(), /Beginning|Ending/);
            await issues.locator('.popup-button-ok').click();
            await issues.locator('input').nth(1).fill('0');
            const saving = page.waitForResponse(response => response.url().endsWith('/api/worldinfo/epub-ranges'));
            await issues.locator('.popup-button-ok').click();
            const result = await saving;
            assert.equal(result.status(), 204);
            const download=await downloaded;
            assert.equal(download.suggestedFilename(),'Synthetic ePub.epub');
            const bytes=Array.from(await fs.readFile(await download.path()));
            const nav=await page.evaluate(async bytes=>{
                const zip=await window.JSZip.loadAsync(new Uint8Array(bytes));
                return zip.file('EPUB/nav.xhtml').async('string');
            },bytes);
            assert.match(nav,/\[001\] - Beginning/);
            assert.match(nav,/\[002\] - Ending/);

            await page.evaluate(async ({request, firstUuid, secondUuid}) => {
                const headers = SillyTavern.getContext().getRequestHeaders();
                const save = () => fetch('/api/worldinfo/epub-ranges',{method:'POST',headers,body:JSON.stringify(request)});
                if ((await save()).status !== 409) throw new Error('Stale correction accepted');
                const response = await fetch('/api/worldinfo/get',{method:'POST',headers,body:JSON.stringify({name:request.name,epub_chapters:true})});
                const {data, metadata} = await response.json();
                const entry = data.entries[0];
                if (entry.STMB_start !== 0 || entry.STMB_end !== 0 || entry.STMB_startUuid !== firstUuid || entry.STMB_endUuid !== firstUuid) throw new Error('Incorrect saved anchors');
                request.version = metadata.version;
                request.changes[0].endUuid = secondUuid;
                if ((await save()).status !== 409) throw new Error('Mismatched anchor accepted');
                request.changes[0].end = 1;
                if ((await save()).status !== 409) throw new Error('Overlapping range accepted');
            }, {request:result.request().postDataJSON(), firstUuid, secondUuid});
        }
        await open();
        const searched = page.waitForResponse(response => response.url().endsWith('/api/chats/search') && response.request().postDataJSON().query === 'needle');
        await page.locator('#select_chat_search').fill('needle');
        await searched;
        await page.waitForFunction(() => document.querySelectorAll('#select_chat_div .select_chat_block').length === 2);
        const beforeSorting = searches;
        await field.selectOption('file_size_bytes');
        await direction.selectOption('asc');
        assert.deepEqual(await names(), ['Alpha.sqlite', 'beta.sqlite']);
        assert.equal(await page.locator('#select_chat_search').inputValue(), 'needle');
        assert.equal(searches, beforeSorting);

        await page.locator('#manage_chats_bulk_select_button').click();
        await page.locator('#select_chat_div .select_chat_block').first().click();
        await page.locator('#select_chat_div .select_chat_block').first().evaluate(row => { row.dataset.sortSmokeIdentity = 'selected'; });
        await direction.selectOption('desc');
        assert.equal(await page.locator('#select_chat_div .manage_chats_bulk_selected[data-sort-smoke-identity="selected"]').count(), 1);
        assert.match(await page.locator('#manage_chats_bulk_selected_count').textContent(), /1 selected/);
        await page.locator('#manage_chats_bulk_cancel').click();
        await field.selectOption('message_count');
        assert.deepEqual(await names(), ['Alpha.sqlite', 'beta.sqlite']);

        assert.equal(await page.locator('#manage_chats_owner_select option[value="group:sorting-smoke"]').count(), 1);
        await Promise.all([
            page.waitForResponse(response => response.url().endsWith('/api/chats/search') && response.request().postDataJSON().group_id === 'sorting-smoke'),
            page.locator('#manage_chats_owner_select').selectOption('group:sorting-smoke', { force: true, timeout: 10000 }),
        ]);
        await page.waitForFunction(() => document.querySelector('#select_chat_div .select_chat_block_filename')?.textContent === 'Alpha.sqlite');
        assert.equal(await field.inputValue(), 'message_count');

        await page.locator('#manage_chats_mode_switch').click();
        await page.waitForFunction(() => document.querySelectorAll('#select_chat_div .select_chat_block').length === 6);
        const saved = page.waitForResponse(response => {
            if (!response.url().endsWith('/api/settings/save')) return false;
            const preferences = response.request().postDataJSON().accountStorage;
            return preferences?.ManageChats_sort_field === 'file_name' && preferences?.ManageChats_sort_direction === 'asc';
        });
        await field.selectOption('file_name');
        await direction.selectOption('asc');
        assert.deepEqual(await names(), ['Alpha.sqlite', 'beta.sqlite', 'Alpha.sqlite', 'beta.sqlite', 'Alpha.sqlite', 'beta.sqlite']);
        assert.deepEqual(await page.locator('#select_chat_div').evaluate(container => [...container.children].map(child =>
            child.querySelector('.select_chat_block_filename')?.textContent || child.textContent)),
        ['Character chats', 'Alpha.sqlite', 'beta.sqlite', 'Group chats', 'First group', 'Alpha.sqlite', 'beta.sqlite', 'Second group', 'Alpha.sqlite', 'beta.sqlite']);
        const orphanSearch = page.waitForResponse(response => response.url().endsWith('/api/chats/orphaned') && response.request().postDataJSON().query === 'needle');
        await page.locator('#select_chat_search').fill('needle');
        await orphanSearch;
        await page.waitForFunction(() => document.querySelectorAll('#select_chat_div .select_chat_block').length === 6);
        assert.deepEqual(await names(), ['Alpha.sqlite', 'beta.sqlite', 'Alpha.sqlite', 'beta.sqlite', 'Alpha.sqlite', 'beta.sqlite']);

        await page.locator('#select_chat_cross').click();
        await page.locator('#shadow_select_chat_popup').waitFor({ state: 'hidden' });
        await open();
        assert.equal(await field.inputValue(), 'file_name');
        assert.equal(await direction.inputValue(), 'asc');
        const viewport = page.viewportSize();
        await page.setViewportSize({ width: 390, height: 800 });
        for (const control of [field, direction]) {
            const bounds = await control.boundingBox();
            assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 390 && bounds.height > 0, 'Sort controls fit a narrow screen');
        }
        await page.setViewportSize(viewport);
        assert.deepEqual(await names(), ['Alpha.sqlite', 'beta.sqlite']);
        assert.deepEqual(await page.evaluate(() => {
            const storage = globalThis.SillyTavern.getContext().accountStorage;
            return [storage.getItem('ManageChats_sort_field'), storage.getItem('ManageChats_sort_direction')];
        }), ['file_name', 'asc']);
        // Reload forces the controls to initialize from persisted account preferences.
        await saved;
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => Boolean(globalThis.SillyTavern?.getContext().characters.some(character => character.name === 'Sorting Smoke')));
        await page.evaluate(async () => {
            const context = globalThis.SillyTavern.getContext();
            await context.selectCharacterById(context.characters.findIndex(character => character.name === 'Sorting Smoke'));
        });
        await open();
        assert.equal(await field.inputValue(), 'file_name');
        assert.equal(await direction.inputValue(), 'asc');
    } finally {
        await page.locator('#select_chat_cross').evaluate(button => button.click());
        await page.unroute('**/api/chats/search', searchHandler);
        await page.unroute('**/api/chats/orphaned', orphanHandler);
    }
}
