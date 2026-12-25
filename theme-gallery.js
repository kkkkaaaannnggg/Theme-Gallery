import { clearThumbnail } from './theme-thumbnail.js';
import { linkedScripts, runnerLibrary, saveScriptLinks } from './theme-scripts.js';
import { createPreviews, previewAvatars } from './theme-preview.js';
import { callGenericPopup, POPUP_TYPE } from '../../../popup.js';
import { accountStorage } from '../../../util/AccountStorage.js';

const folderKey = 'themeGallery.folders';
const locationKey = name => 'themeGallery.folder.' + name;
const imageKey = name => 'themeGallery.image.' + name;
const folderOf = name => accountStorage.getItem(locationKey(name)) || '';

export function forgetTheme(name) {
    clearThumbnail(name);
    accountStorage.removeItem(locationKey(name));
    accountStorage.removeItem(imageKey(name));
}

async function thumbnail(file, width = 480, height = 270) {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const scale = Math.max(canvas.width / bitmap.width, canvas.height / bitmap.height);
    const w = bitmap.width * scale;
    const h = bitmap.height * scale;
    canvas.getContext('2d').drawImage(bitmap, (width - w) / 2, (height - h) / 2, w, h);
    bitmap.close();
    return canvas.toDataURL('image/webp', 0.8);
}

// Legacy folders used their name as the storage key. Keep that ID through renames.
function readFolders() {
    const saved = JSON.parse(accountStorage.getItem(folderKey) || '[]');
    return saved.map(f => typeof f === 'string' ? { id: f, name: f, parent: '*' } : f);
}

function icon(name) {
    return `<i aria-hidden="true" class="fa-solid fa-${name}"></i>`;
}

function action(label, glyph, run) {
    const button = document.createElement('button');
    button.type = 'button';
    button.innerHTML = icon(glyph);
    button.title = label;
    button.setAttribute('aria-label', label);
    button.onclick = run;
    return button;
}

export function openThemeGallery({ themes, current, apply, importTheme, removeTheme, refreshThemeSelection, files }) {
    const host = document.createElement('div');
    host.className = 'theme-gallery-host';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `
        <link rel="stylesheet" href="/css/fontawesome.min.css">
        <link rel="stylesheet" href="/css/solid.min.css">
        <link rel="stylesheet" href="${new URL('./theme-gallery.css', import.meta.url).pathname}">
        <section>
            <header>
                <h2>${icon('layer-group')}테마 관리</h2>
                <label class="search">${icon('magnifying-glass')}<input type="search" placeholder="테마 검색" aria-label="테마 검색"></label>
                <button class="primary" id="import">${icon('arrow-up-from-bracket')}불러오기</button>
                <input hidden type="file" multiple accept=".json">
                <button id="settings" aria-label="테마 관리 설정" title="테마 관리 설정">${icon('gear')}</button>
                <button id="close" aria-label="닫기" title="닫기">${icon('xmark')}</button>
            </header>
            <aside>
                <nav aria-label="라이브러리"></nav>
                <div class="heading">내 폴더<button id="addRoot" title="최상위 폴더 만들기" aria-label="최상위 폴더 만들기">${icon('plus')}</button></div>
                <div id="tree"></div>

            </aside>
            <div class="library">
                <div class="toolbar">
                    <div id="path"></div>
                    <div id="manage"></div>
                    <button id="new">${icon('folder-plus')}새 폴더</button>
                    <button id="select">${icon('circle-check')}선택</button>
                </div>
                <div id="bulk" hidden>
                    <button id="all"></button><b id="count"></b>
                    <button id="move">${icon('folder-open')}이동</button>
                    <button id="delete">${icon('trash-can')}삭제</button>
                </div>
                <output aria-live="polite"></output>
                <main>
                    <div id="children"></div>
                    <div id="grid"></div>
                    <div id="empty" hidden></div>
                </main>
            </div>
        </section>
        <dialog id="editor"><form method="dialog">
            <h3></h3><p></p>
            <input type="text" placeholder="폴더 이름" aria-label="폴더 이름" autocomplete="off">
            <div class="destinations"></div>
            <div class="error" role="alert"></div>
            <footer><button type="button">취소</button><button class="primary" type="submit"></button></footer>
        </form></dialog>
        <dialog id="preferences" aria-labelledby="settingsTitle">
            <div class="prefTitle"><h3 id="settingsTitle">테마 관리 설정</h3>
                <button aria-label="설정 닫기">${icon('xmark')}</button>
            </div>
            <fieldset><legend>화면 모드</legend>
                <div class="choices">
                    <button data-mode="light">${icon('sun')}라이트</button>
                    <button data-mode="dark">${icon('moon')}다크</button>
                </div>
            </fieldset>
            <fieldset><legend>폴더 표시</legend>
                <div class="choices">
                    <button data-layout="icon">${icon('folder')}아이콘</button>
                    <button data-layout="preview">${icon('table-cells-large')}미리보기</button>
                </div>
                <div class="hint">하위 폴더를 포함해 테마를 최대 4개까지 보여줍니다.</div>
            </fieldset>
            <fieldset><legend>미리보기 프로필 사진</legend>
                <div id="portraits"></div>
                <div class="hint">여기서 바꾼 사진은 미리보기에만 사용됩니다. 페르소나나 캐릭터를 바꿔도 미리보기는 유지됩니다.</div>
            </fieldset>
            <button id="closeAfter" role="switch">테마 적용 후 닫기<span></span></button>
            <button class="primary" id="done">완료</button>
        </dialog>
        <dialog id="scripts" aria-labelledby="scriptsTitle">
            <div class="prefTitle"><h3 id="scriptsTitle">JS 러너 연동</h3>
                <button aria-label="연동 창 닫기">${icon('xmark')}</button>
            </div>
            <div id="scriptTheme"></div>
            <div class="hint">이 테마를 적용하면 선택한 전역 스크립트가 켜집니다. 다른 테마로 바꾸거나 연결을 해제하면 꺼집니다. 여러 테마에 함께 연결할 수 있습니다.</div>
            <input id="scriptSearch" type="search" placeholder="스크립트 검색" aria-label="스크립트 검색">
            <div id="scriptList"></div>
            <div id="scriptInfo" class="hint"></div>
            <footer><button id="unlink">모두 해제</button><button class="primary" id="saveLinks">연결 저장</button></footer>
        </dialog>`;
    const find = selector => root.querySelector(selector);
    const grid = find('#grid');
    let previews = createPreviews(find('main'));
    const search = find('[type=search]');
    const status = find('output');
    const picker = find('header [type=file]');
    const folders = readFolders();
    const selected = new Set();
    const collapsed = new Set();
    const lookup = id => folders.find(f => f.id === id);
    const children = id => folders.filter(f => f.parent === id);
    let folder = '*';
    let selecting = false;
    let dragging = null;
    let visible = [];
    let busy = false;
    let dialog;
    const settings = find('#preferences');
    function portraits() {
        const container = find('#portraits');
        container.replaceChildren();
        for (const [who, src] of Object.entries(previewAvatars())) {
            const key = 'themeGallery.avatar.' + who;
            const label = who === 'user' ? '내 사진' : '캐릭터';
            const picker = document.createElement('input');
            picker.type = 'file';
            picker.accept = 'image/png,image/jpeg,image/webp';
            picker.hidden = true;
            const change = action(label + ' 변경', 'camera', () => picker.click());
            const img = new Image();
            img.alt = '';
            img.src = src;
            change.prepend(img, label);
            const reset = action(label + ' 기본값 복원', 'rotate-left', () => update(null));
            reset.hidden = !accountStorage.getItem(key);
            function update(data) {
                if (data) accountStorage.setItem(key, data);
                else accountStorage.removeItem(key);
                previews.clear();
                previews = createPreviews(find('main'));
                portraits();
                render();
            }
            picker.onchange = async () => {
                if (!picker.files.length) return;
                try {
                    update(await thumbnail(picker.files[0], 256, 256));
                } catch {
                    toastr.error('사진을 불러오지 못했습니다.');
                }
            };
            const row = document.createElement('div');
            row.append(change, reset, picker);
            container.append(row);
        }
    }
    find('#settings').onclick = () => {
        portraits();
        settings.showModal();
    };
    find('#done').onclick = find('.prefTitle button').onclick = () => settings.close();
    function preference(key, fallback) {
        const buttons = root.querySelectorAll('[data-' + key + ']');
        function update(value) {
            host.dataset[key] = value;
            for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset[key] === value));
        }
        update(accountStorage.getItem('themeGallery.' + key) || fallback);
        for (const button of buttons) {
            button.onclick = () => {
                const value = button.dataset[key];
                if (host.dataset[key] === value) return;
                accountStorage.setItem('themeGallery.' + key, value);
                update(value);
                if (key === 'layout') render();
            };
        }
    }
    preference('mode', 'light');
    preference('layout', 'icon');
    const closeAfter = find('#closeAfter');
    const shouldClose = () => closeAfter.getAttribute('aria-checked') === 'true';
    closeAfter.setAttribute('aria-checked', String(accountStorage.getItem('themeGallery.closeAfter') === 'true'));
    closeAfter.onclick = () => {
        const value = String(!shouldClose());
        accountStorage.setItem('themeGallery.closeAfter', value);
        closeAfter.setAttribute('aria-checked', value);
    };
    find('#close').onclick = () => dialog?.completeNegative();
    root.addEventListener('keydown', event => {
        if (event.key === 'Enter') event.stopPropagation();
        if (event.key === 'Escape' && (settings.open || find('#scripts').open)) {
            event.stopPropagation();
            return;
        }
        if (event.key === 'Escape' && (find('#editor').open || selecting)) {
            event.stopPropagation();
            if (!find('#editor').open) {
                event.preventDefault();
                setMode(false);
            }
        }
    });

    function path(id) {
        const result = [];
        for (let f = lookup(id); f && !result.includes(f); f = lookup(f.parent)) result.unshift(f);
        return result;
    }

    function navigate(id) {
        folder = id;
        for (const f of path(id)) collapsed.delete(f.id);
        search.value = '';
        status.textContent = '';
        find('main').scrollTop = 0;
        setMode(false);
        render();
    }

    function endDrag() {
        dragging = null;
        root.querySelectorAll('.target').forEach(el => el.classList.remove('target'));
    }

    function draggable(button, payload) {
        button.draggable = true;
        button.ondragstart = event => {
            dragging = payload();
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('application/x-st-themes', 'move');
        };
        button.ondragend = endDrag;
    }

    function dropTarget(button, id) {
        function allowed() {
            if (!dragging) return false;
            const source = dragging.folder;
            if (!source) return id !== '*';
            return id !== '' && source.parent !== id && !path(id).includes(source);
        }
        button.ondragover = event => {
            if (!allowed()) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
            button.classList.add('target');
        };
        button.ondragleave = () => button.classList.remove('target');
        button.ondrop = event => {
            if (!allowed()) return;
            event.preventDefault();
            const { folder: source, names } = dragging;
            endDrag();
            if (!source) return moveThemes(names, id);
            if (duplicate(id, source.name, source.id)) {
                status.textContent = '같은 이름의 폴더가 있어 이동할 수 없습니다.';
                return;
            }
            source.parent = id;
            saveFolders(id);
        };
    }

    function folderButton(id, name, glyph, count) {
        const button = action(name, glyph, () => navigate(id));
        const label = document.createElement('span');
        label.textContent = name;
        const amount = document.createElement('small');
        amount.textContent = count;
        button.append(label, amount);
        if (lookup(id)) draggable(button, () => ({ folder: lookup(id) }));
        dropTarget(button, id);
        if (id === folder) button.setAttribute('aria-current', 'page');
        return button;
    }

    function drawFolders() {
        const counts = new Map();
        const covers = new Map();
        for (const t of themes) {
            const id = folderOf(t.name);
            for (const key of id ? path(id).map(f => f.id) : ['']) {
                counts.set(key, (counts.get(key) || 0) + 1);
                if (host.dataset.layout === 'preview' && lookup(key)?.parent === folder) {
                    if (!covers.has(key)) covers.set(key, []);
                    if (covers.get(key).length < 4) covers.get(key).push(t);
                }
            }
        }
        find('nav').replaceChildren(folderButton('*', '모든 테마', 'table-cells-large', themes.length),
            folderButton('', '미분류', 'inbox', counts.get('') || 0));
        const tree = find('#tree');
        tree.replaceChildren();
        function branch(id, depth) {
            for (const f of children(id)) {
                const row = document.createElement('div');
                row.className = 'branch';
                row.style.paddingLeft = Math.min(depth, 6) * 13 + 'px';
                const closed = collapsed.has(f.id);
                const toggle = action(f.name + (closed ? ' 펼치기' : ' 접기'), closed ? 'chevron-right' : 'chevron-down', () => {
                    if (closed) collapsed.delete(f.id);
                    else collapsed.add(f.id);
                    render();
                });
                toggle.setAttribute('aria-expanded', String(!closed));
                toggle.disabled = !children(f.id).length;
                row.append(toggle, folderButton(f.id, f.name, f.id === folder ? 'folder-open' : 'folder', counts.get(f.id) || 0));
                tree.append(row);
                if (!closed) branch(f.id, depth + 1);
            }
        }
        branch('*', 0);
        if (!folders.length) {
            const add = action('첫 폴더 만들기', 'folder-plus', () => editFolder('new', '*'));
            add.append('폴더 만들기');
            tree.append(add);
        }
        const trail = find('#path');
        const home = document.createElement('button');
        home.textContent = folder === '' ? '미분류' : '모든 테마';
        home.onclick = () => navigate(folder === '' ? '' : '*');
        dropTarget(home, folder === '' ? '' : '*');
        trail.replaceChildren(home);
        for (const f of path(folder)) {
            const crumb = document.createElement('button');
            crumb.textContent = crumb.title = f.name;
            crumb.onclick = () => navigate(f.id);
            dropTarget(crumb, f.id);
            trail.append('›', crumb);
        }
        const manage = find('#manage');
        manage.replaceChildren();
        if (lookup(folder)) {
            manage.append(action('이름 변경', 'pen', () => editFolder('rename')),
                action('폴더 이동', 'folder-tree', () => moveItems(true)),
                action('폴더 삭제', 'trash-can', () => editFolder('drop')));
        }
        const tiles = search.value.trim() ? [] : children(folder).map(f => {
            const tile = folderButton(f.id, f.name, 'folder', counts.get(f.id) || 0);
            const samples = covers.get(f.id);
            if (samples) {
                const mosaic = document.createElement('div');
                mosaic.className = 'mosaic';
                mosaic.setAttribute('aria-hidden', 'true');
                for (const t of samples) mosaic.append(previews.create(t, accountStorage.getItem(imageKey(t.name))));
                tile.querySelector('i').replaceWith(mosaic);
            }
            return tile;
        });
        find('#children').replaceChildren(...tiles);
        find('#new').hidden = folder === '';
        requestAnimationFrame(() => { trail.scrollLeft = trail.scrollWidth; });
    }

    function sync() {
        const all = selected.size === visible.length && visible.length > 0;
        find('#all').textContent = all ? '선택 해제' : '전체 선택';
        find('#all').disabled = !visible.length;
        find('#count').textContent = selected.size + '개 선택';
        find('#delete').disabled = find('#move').disabled = !selected.size;
        for (const item of grid.children) {
            const name = item.dataset.name;
            const button = item.querySelector('.apply');
            button.title = name + (selecting ? ' 선택' : ' 적용');
            button.setAttribute('aria-label', button.title);
            if (selecting) button.setAttribute('aria-pressed', String(selected.has(name)));
            else button.removeAttribute('aria-pressed');
            item.classList.toggle('chosen', selected.has(name));
            item.classList.toggle('current', name === current());
        }
    }

    function setMode(enabled) {
        selecting = enabled;
        selected.clear();
        find('section').classList.toggle('selecting', enabled);
        find('#select').innerHTML = enabled ? '완료' : icon('circle-check') + '선택';
        find('#bulk').hidden = !enabled;
        sync();
    }

    function scriptPicker(name, trigger) {
        const modal = find('#scripts');
        const list = find('#scriptList');
        const input = find('#scriptSearch');
        const save = find('#saveLinks');
        const info = find('#scriptInfo');
        const linked = linkedScripts(name);
        const checked = new Set(linked.map(s => s.id));
        let scripts;
        try {
            scripts = runnerLibrary();
        } catch (error) {
            console.warn('JS runner unavailable', error);
        }
        find('#scriptTheme').textContent = name;
        find('#scripts .prefTitle button').onclick = () => modal.close();
        input.value = '';
        list.replaceChildren();
        const available = scripts || [];
        const missing = linked.filter(item => !available.some(s => s.id === item.id));
        const items = [...available, ...missing.map(s => ({ ...s, missing: true }))];
        input.hidden = items.length < 6;
        find('#unlink').hidden = !items.length;
        save.disabled = !scripts || !items.length;
        function draw() {
            const query = input.value.toLowerCase().trim();
            list.replaceChildren();
            for (const script of items) {
                const title = [script.group, script.name].filter(Boolean).join(' / ');
                if (!title.toLowerCase().includes(query)) continue;
                const selected = checked.has(script.id);
                const row = action(title, selected ? 'circle-check' : 'circle', () => {
                    if (selected) checked.delete(script.id);
                    else checked.add(script.id);
                    draw();
                    list.children[index]?.focus({ preventScroll: true });
                });
                const index = list.childElementCount;
                row.setAttribute('aria-pressed', String(selected));
                const label = document.createElement('span');
                label.textContent = title;
                const state = document.createElement('small');
                state.textContent = script.missing ? '찾을 수 없음' : script.blocked || (script.enabled ? '켜짐' : '꺼짐');
                row.append(label, state);
                row.disabled = !!script.missing && !selected;
                list.append(row);
            }
            if (!list.childElementCount) list.textContent = query ? '검색 결과가 없습니다.' : '등록된 전역 스크립트가 없습니다.';
            info.textContent = !scripts ? 'JS-Slash-Runner 확장을 활성화한 뒤 다시 열어 주세요.' :
                items.some(s => checked.has(s.id) && s.blocked) ? 'JS 러너의 전역 스크립트와 해당 폴더를 켜야 실행됩니다.' :
                    '선택 ' + checked.size + '개 · 저장하면 현재 테마에 바로 반영됩니다.';
        }
        input.oninput = draw;
        find('#unlink').onclick = () => {
            checked.clear();
            draw();
        };
        save.onclick = () => {
            const next = items.filter(s => checked.has(s.id));
            saveScriptLinks(name, next, current());
            trigger.classList.toggle('linked', !!next.length);
            trigger.title = next.length ? 'JS 러너 연동 · ' + next.length + '개' : 'JS 러너 연동';
            modal.close();
            render();
        };
        draw();
        modal.showModal();
    }

    function card(theme) {
        const { name } = theme;
        const item = document.createElement('article');
        item.dataset.name = name;
        const image = accountStorage.getItem(imageKey(name));
        item.innerHTML = `
            <button class="apply"><span class="mark">${icon('check')}</span>
                <span class="badge">${icon('check')}사용 중</span>
                <strong></strong>
            </button>
            <div class="tools"></div>
            <input type="file" accept="image/png,image/jpeg,image/webp" hidden>`;
        const photo = item.querySelector('input');
        const button = item.querySelector('.apply');
        button.prepend(previews.create(theme, image));
        draggable(button, () => ({ names: selected.has(name) ? [...selected] : [name] }));
        item.querySelector('strong').textContent = name;
        const tools = item.querySelector('.tools');
        const link = action('JS 러너 연동', 'code', () => scriptPicker(name, link));
        const count = linkedScripts(name).length;
        link.classList.toggle('linked', !!count);
        if (count) link.title += ' · ' + count + '개';
        tools.append(link, action('확대', 'expand', async () => {
            if (await previews.enlarge(theme)) activate();
        }), action('사진 지정', 'image', () => photo.click()));
        if (image) tools.append(action('자동 미리보기로 복원', 'rotate-left', () => {
            accountStorage.removeItem(imageKey(name));
            render();
        }));
        function activate() {
            apply(name);
            if (shouldClose() && dialog) return dialog.completeAffirmative();
            sync();
        }
        button.onclick = () => {
            if (!selecting) return activate();
            if (selected.has(name)) selected.delete(name);
            else selected.add(name);
            sync();
        };
        photo.onchange = async () => {
            if (!photo.files.length) return;
            try {
                const data = await thumbnail(photo.files[0]);
                if (themes.includes(theme)) accountStorage.setItem(imageKey(name), data);
                render();
            } catch {
                status.textContent = '사진을 읽을 수 없습니다.';
            }
        };
        return item;
    }

    function render() {
        const query = search.value.trim().toLowerCase();
        visible = themes.filter(t => (folder === '*' || folderOf(t.name) === folder)
            && t.name.toLowerCase().includes(query));
        previews.clear();
        drawFolders();
        grid.replaceChildren(...visible.map(card));
        find('#empty').hidden = !!visible.length || !!find('#children').childElementCount;
        const empty = find('#empty');
        empty.innerHTML = icon(query ? 'magnifying-glass' : 'folder-open');
        empty.append(query ? '검색 결과가 없습니다' : '아직 테마가 없습니다');
        const next = document.createElement('button');
        next.textContent = query ? '검색 지우기' : '테마 불러오기';
        next.onclick = () => query ? navigate(folder) : picker.click();
        empty.append(next);
        sync();
    }

    function editor(title, submit, { text = '', initial, targets, danger = false, validate } = {}) {
        const modal = find('#editor');
        const input = find('#editor input');
        const choices = find('.destinations');
        const confirm = find('[type=submit]');
        find('h3').textContent = title;
        find('p').textContent = text;
        find('.error').textContent = '';
        input.hidden = initial === undefined;
        input.value = initial ?? '';
        confirm.textContent = submit;
        confirm.disabled = !!targets;
        confirm.classList.toggle('danger', danger);
        choices.replaceChildren();
        let destination;
        for (const { id, label, depth } of targets || []) {
            const entry = action(label, id === '' ? 'inbox' : 'folder', () => {
                destination = id;
                for (const b of choices.children) b.setAttribute('aria-pressed', String(b === entry));
                confirm.disabled = false;
            });
            entry.append(label);
            entry.style.paddingLeft = (12 + 16 * depth) + 'px';
            choices.append(entry);
        }
        find('footer button').onclick = () => modal.close();
        let value = null;
        find('form').onsubmit = event => {
            event.preventDefault();
            const answer = targets ? destination : input.hidden ? true : input.value.trim();
            const error = validate?.(answer);
            if (error) {
                find('.error').textContent = error;
                return;
            }
            value = answer;
            modal.close();
        };
        return new Promise(resolve => {
            modal.onclose = () => resolve(value);
            modal.showModal();
            if (!input.hidden) {
                input.focus();
                input.select();
            }
        });
    }

    function saveFolders(id) {
        accountStorage.setItem(folderKey, JSON.stringify(folders));
        navigate(id);
    }

    function duplicate(parent, name, except) {
        return children(parent).some(f => f.id !== except && f.name === name);
    }

    async function editFolder(action, parent = folder) {
        const old = lookup(folder);
        if (action === 'drop') {
            const confirmed = await editor('폴더 삭제', '폴더만 삭제', {
                text: '“' + old.name + '”의 하위 폴더는 한 단계 위로 옮기고, 바로 안에 있는 테마는 미분류로 옮깁니다.',
                danger: true,
            });
            if (!confirmed) return;
            for (const child of children(old.id)) {
                const base = child.name;
                let i = 2;
                while (duplicate(old.parent, child.name, old.id)) child.name = base + ' (' + i++ + ')';
                child.parent = old.parent;
            }
            for (const { name } of themes) {
                if (folderOf(name) === old.id) accountStorage.removeItem(locationKey(name));
            }
            folders.splice(folders.indexOf(old), 1);
            return saveFolders(old.parent);
        }
        const rename = action === 'rename';
        if (rename) parent = old.parent;
        const name = await editor(rename ? '폴더 이름 변경' : '새 폴더', rename ? '저장' : '만들기', {
            initial: rename ? old.name : '',
            text: !rename && selected.size ? '선택한 테마 ' + selected.size + '개를 새 폴더로 옮깁니다.' : '',
            validate: value => !value ? '폴더 이름을 입력하세요.' :
                duplicate(parent, value, rename ? old.id : null) ? '같은 위치에 이 이름이 이미 있습니다.' : '',
        });
        if (!name) return;
        if (rename) {
            old.name = name;
            return saveFolders(old.id);
        }
        let id;
        do {
            id = 'folder-' + crypto.getRandomValues(new Uint32Array(3)).join('-');
        } while (lookup(id));
        folders.push({ id, name, parent });
        for (const theme of selected) accountStorage.setItem(locationKey(theme), id);
        saveFolders(id);
    }

    function moveThemes(names, id) {
        for (const name of names) accountStorage.setItem(locationKey(name), id);
        navigate(id);
    }

    async function moveItems(isFolder) {
        const old = lookup(folder);
        const targets = [{ id: isFolder ? '*' : '', label: isFolder ? '최상위' : '미분류', depth: 0 }];
        function list(id, depth) {
            for (const f of children(id)) {
                if (isFolder && f.id === folder) continue;
                targets.push({ id: f.id, label: f.name, depth });
                list(f.id, depth + 1);
            }
        }
        list('*', 0);
        const dest = await editor(isFolder ? '폴더 이동' : '테마 ' + selected.size + '개 이동', '여기로 이동', {
            targets,
            validate: id => isFolder && duplicate(id, old.name, old.id) ? '같은 이름의 폴더가 있습니다.' : '',
        });
        if (dest === null) return;
        if (isFolder) {
            old.parent = dest;
            saveFolders(old.id);
        } else {
            moveThemes(selected, dest);
        }
    }

    async function batch(list, importing) {
        if (!list.length || busy) return;
        busy = true;
        find('section').inert = true;
        const failures = [];
        const destination = folder;
        setMode(false);
        try {
            for (const [index, entry] of list.entries()) {
                status.textContent = (importing ? '불러오는 중 ' : '삭제 중 ') + (index + 1) + ' / ' + list.length;
                try {
                    if (importing) {
                        const name = await importTheme(entry);
                        if (destination !== '*') accountStorage.setItem(locationKey(name), destination);
                    } else {
                        await removeTheme(entry);
                    }
                } catch (error) {
                    failures.push((entry.name || entry) + ' · ' + error.message);
                }
            }
            if (!importing) refreshThemeSelection();
            else search.value = '';
            status.textContent = (list.length - failures.length) + (importing ? '개 불러옴' : '개 삭제됨')
                + (failures.length ? '  /  실패 ' + failures.length + '개\n' + failures.join('\n') : '');
        } finally {
            busy = false;
            find('section').inert = false;
            render();
        }
    }

    search.oninput = () => {
        selected.clear();
        find('main').scrollTop = 0;
        status.textContent = '';
        render();
    };
    find('#new').onclick = () => editFolder('new');
    find('#addRoot').onclick = () => editFolder('new', '*');
    find('#select').onclick = () => setMode(!selecting);
    find('#all').onclick = () => {
        if (selected.size === visible.length) selected.clear();
        else visible.forEach(t => selected.add(t.name));
        sync();
    };
    find('#move').onclick = () => moveItems(false);
    find('#delete').onclick = async () => {
        const names = [...selected];
        if (await editor('테마 ' + names.length + '개를 영구 삭제할까요?', '영구 삭제', {
            text: names.join('\n'), danger: true,
        })) await batch(names, false);
    };
    find('#import').onclick = () => picker.click();
    picker.onchange = () => {
        const list = Array.from(picker.files);
        picker.value = '';
        batch(list, true);
    };
    render();
    return callGenericPopup(host, POPUP_TYPE.TEXT, '', {
        large: true, okButton: false,
        onClose: previews.clear,
        onClosing: () => !busy,
        onOpen: popup => {
            dialog = popup;
            popup.dlg.setAttribute('aria-label', '테마 관리');
            batch(files, true);
        },
    });
}
