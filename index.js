import { getRequestHeaders, saveSettingsDebounced } from '../../../../script.js';
import { eventSource, event_types } from '../../../events.js';
import { power_user } from '../../../power-user.js';
import { getFileText, getSanitizedFilename } from '../../../utils.js';
import { openThemeGallery, forgetTheme } from './theme-gallery.js';
import { linkedScripts, saveScriptLinks, syncThemeScripts } from './theme-scripts.js';

const themes = [];
// Core keeps its own in-memory theme list. Names deleted here stay there until reload.
const deletedThisSession = new Set();
let syncedTheme = null;

const select = () => /** @type {HTMLSelectElement} */ (document.getElementById('themes'));
const hasOption = name => Array.from(select()?.options ?? []).some(option => option.value === name);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function loadThemes() {
    const response = await fetch('/api/settings/get', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({}),
    });
    if (!response.ok) throw new Error('테마 목록을 불러오지 못했습니다');
    const data = await response.json();
    themes.splice(0, themes.length, ...(Array.isArray(data.themes) ? data.themes : []));
}

function syncScripts(force = false) {
    const name = power_user.theme;
    if (!force && name === syncedTheme) return;
    syncedTheme = name;
    syncThemeScripts(name);
}

// Imports go through SillyTavern's own import input so the core theme list stays consistent.
async function importTheme(file) {
    const parsed = JSON.parse(await getFileText(file));
    if (typeof parsed?.name !== 'string' || !parsed.name.trim() ||
        !Object.keys(parsed).some(key => key.endsWith('_color') || key === 'custom_css' || key === 'blur_strength')) {
        throw new Error('테마 형식을 확인하세요');
    }
    const name = parsed.name;
    const filename = name + '.json';
    if (await getSanitizedFilename(filename) !== filename) throw new Error('사용할 수 없는 테마 이름');
    if (deletedThisSession.has(name)) throw new Error('방금 삭제한 이름 · 새로고침 후 다시 불러오세요');
    const lower = name.toLowerCase();
    if (themes.some(t => t.name.toLowerCase() === lower) ||
        Array.from(select().options).some(o => o.value.toLowerCase() === lower)) {
        throw new Error('이미 있는 이름');
    }

    const input = /** @type {HTMLInputElement} */ (document.getElementById('ui_preset_import_file'));
    const previous = power_user.theme;
    const transfer = new DataTransfer();
    transfer.items.add(file);
    input.files = transfer.files;
    $(input).trigger('change');
    // Core clears the input in its finally block once the import has finished.
    while (input.files?.length) await sleep(50);

    if (power_user.theme !== previous) {
        power_user.theme = previous;
        saveSettingsDebounced();
    }
    select().value = previous;
    if (!hasOption(name)) throw new Error('불러오지 못했습니다');
    themes.push(parsed);
    return name;
}

async function removeTheme(name) {
    const response = await fetch('/api/themes/delete', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ name }),
    });
    if (!response.ok) throw new Error('삭제 실패');
    deletedThisSession.add(name);
    const index = themes.findIndex(theme => theme.name === name);
    if (index !== -1) themes.splice(index, 1);
    for (const option of Array.from(select().options)) {
        if (option.value === name) option.remove();
    }
    cleanup(name);
}

function cleanup(name) {
    forgetTheme(name);
    if (linkedScripts(name).length) saveScriptLinks(name, [], power_user.theme);
}

function refreshThemeSelection() {
    if (themes.some(theme => theme.name === power_user.theme)) return;
    const next = themes.find(theme => hasOption(theme.name))?.name;
    if (next) {
        $('#themes').val(next).trigger('change');
    } else {
        power_user.theme = '';
        saveSettingsDebounced();
    }
}

async function showGallery() {
    try {
        await loadThemes();
    } catch (error) {
        console.error('[Theme-Gallery]', error);
        toastr.error(error.message);
        return;
    }
    return openThemeGallery({
        themes, importTheme, removeTheme, refreshThemeSelection, files: [],
        current: () => power_user.theme,
        apply: name => $('#themes').val(name).trigger('change'),
    });
}

function addButton() {
    if (document.getElementById('theme-gallery')) return;
    const container = document.querySelector('#UI-presets-block .title_restorable .flex-container');
    if (!container) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.id = 'theme-gallery';
    button.className = 'menu_button menu_button_icon margin0';
    button.title = '테마 관리';
    button.innerHTML = '<i class="fa-solid fa-table-cells-large"></i> 테마 관리';
    button.addEventListener('click', () => showGallery());
    container.prepend(button);
}

// Clean gallery data when a theme is deleted with SillyTavern's own delete button.
function watchDeletes() {
    const themesSelect = select();
    if (!themesSelect) return;
    new MutationObserver(records => {
        const removed = records.flatMap(r => Array.from(r.removedNodes))
            .filter(node => node instanceof HTMLOptionElement).map(node => node.value);
        if (!removed.length) return;
        setTimeout(() => {
            for (const name of removed) {
                if (hasOption(name)) continue;
                deletedThisSession.add(name);
                cleanup(name);
            }
        }, 1000);
    }).observe(themesSelect, { childList: true });
}

jQuery(() => {
    addButton();
    watchDeletes();
    $('#themes').on('change', () => syncScripts());
    eventSource.on(event_types.SETTINGS_UPDATED, () => syncScripts());
    eventSource.once(event_types.APP_READY, () => syncScripts(true));
});
