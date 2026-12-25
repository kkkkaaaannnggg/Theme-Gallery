import { accountStorage } from '../../../util/AccountStorage.js';

const key = 'themeGallery.scriptLinks';
const scope = { type: 'global' };

function readLinks() {
    return new Map(JSON.parse(accountStorage.getItem(key) || '[]'));
}

export function linkedScripts(theme) {
    return readLinks().get(theme) || [];
}

function entries(trees) {
    return trees.flatMap(node => node.type === 'folder'
        ? node.scripts.map(script => ({ script, folder: node }))
        : [{ script: node }]);
}

export function runnerLibrary() {
    const runner = globalThis.TavernHelper;
    if (!runner?.getScriptTrees || !runner?.replaceScriptTrees) return null;
    const globalEnabled = globalThis.SillyTavern.getContext().extensionSettings.tavern_helper?.script?.enabled?.global !== false;
    return entries(runner.getScriptTrees(scope)).map(({ script, folder }) => ({
        id: script.id, name: script.name || '이름 없는 스크립트',
        group: folder?.name, enabled: script.enabled,
        blocked: !globalEnabled ? '전역 스크립트 꺼짐' : folder && !folder.enabled ? '폴더 꺼짐' : '',
    }));
}

// Only IDs explicitly paired in this account are managed. Never evaluate script content here.
export function syncThemeScripts(theme, removed = []) {
    const links = readLinks();
    const managed = new Set([...links.values()].flat().concat(removed).map(s => s.id));
    if (!managed.size) return;
    const wanted = new Set((links.get(theme) || []).map(s => s.id));
    try {
        const runner = globalThis.TavernHelper;
        if (!runner?.getScriptTrees || !runner?.replaceScriptTrees) return;
        const trees = runner.getScriptTrees(scope);
        let changed = false;
        let blocked = false;
        for (const { script, folder } of entries(trees)) {
            if (!managed.has(script.id)) continue;
            const enabled = wanted.has(script.id);
            if (enabled && folder && !folder.enabled) blocked = true;
            if (script.enabled === enabled) continue;
            script.enabled = enabled;
            changed = true;
        }
        if (changed) runner.replaceScriptTrees(trees, scope);
        if (blocked) toastr.warning('연결한 스크립트의 폴더가 꺼져 있습니다. JS 러너에서 폴더를 켜 주세요.');
    } catch (error) {
        console.warn('Theme script sync failed', error);
        toastr.warning('JS 러너 연동을 확인해 주세요.');
    }
}

export function saveScriptLinks(theme, scripts, active) {
    const links = readLinks();
    const previous = links.get(theme) || [];
    if (scripts.length) links.set(theme, scripts.map(({ id, name }) => ({ id, name })));
    else links.delete(theme);
    accountStorage.setItem(key, JSON.stringify([...links]));
    syncThemeScripts(active, previous);
}
