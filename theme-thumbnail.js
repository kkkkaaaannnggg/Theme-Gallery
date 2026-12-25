import { localforage } from '../../../../lib.js';
import { decoratePreview, previewEffect } from './theme-preview-effects.js';
import { getCurrentUserHandle } from '../../../user.js';
import { getBase64Async, getStringHash } from '../../../utils.js';

const cache = localforage.createInstance({ name: 'SillyTavern_ThemePreviews' });
const keyFor = name => JSON.stringify([getCurrentUserHandle(), name]);

// Only embed static assets from the theme CDN. Do not fetch arbitrary CSS URLs.
const resources = new Map();
async function resource(url) {
    if (!resources.has(url)) {
        const load = async () => {
            const response = await fetch(url, {
                credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
                signal: AbortSignal.timeout(8500),
            });
            if (!response.ok) throw new Error('HTTP ' + response.status);
            const blob = await response.blob();
            if (blob.size > 5 * 1024 * 1024) throw new Error('Oversized preview asset');
            return getBase64Async(blob);
        };
        if (resources.size >= 40) resources.delete(resources.keys().next().value);
        resources.set(url, load().catch(() => {
            resources.delete(url);
            return null;
        }));
    }
    return resources.get(url);
}

export async function embedResources(css) {
    const pattern = /url\(\s*["']?(https:\/\/cdn\.jsdelivr\.net\/(?:gh|fontsource|npm)\/[\w./@+-]+\.(?:png|webp|jpe?g|woff2?))["']?\s*\)/gi;
    const urls = [...new Set(Array.from(css.matchAll(pattern), match => match[1]))].slice(0, 16);
    const assets = new Map(await Promise.all(urls.map(async url => [url, await resource(url)])));
    return {
        css: css.replace(pattern, (original, url) => assets.get(url) ? 'url("' + assets.get(url) + '")' : original),
        complete: [...assets.values()].every(Boolean),
    };
}

export function clearThumbnail(name) {
    cache.removeItem(keyFor(name)).catch(console.warn);
}

// SVG images cannot load external resources. Embed the local sample assets once.
async function asset(path) {
    if (path.startsWith('data:image/')) return path;
    const url = new URL(path, document.baseURI);
    if (url.origin !== location.origin) return '';
    const response = await fetch(url, { redirect: 'error' });
    return response.ok ? getBase64Async(await response.blob()) : '';
}

function styles(sheet) {
    if (!sheet || new URL(sheet.href).origin !== location.origin) return '';
    return Array.from(sheet.cssRules, rule => {
        if (rule.type === CSSRule.IMPORT_RULE) return styles(rule.styleSheet);
        if (rule.type === CSSRule.FONT_FACE_RULE) return '';
        return rule.cssText;
    }).join('\n');
}

async function prepare(sample) {
    const doc = sample.cloneNode(true);
    const links = new Set(Array.from(sample.querySelectorAll('link'), link => link.getAttribute('href')));
    const css = Array.from(document.querySelectorAll('link[rel="stylesheet"]'))
        .filter(link => links.has(link.getAttribute('href')))
        .map(link => styles(link.sheet)).join('\n');
    doc.head.replaceChildren();
    const bg = doc.querySelector('#bg1');
    const url = bg.style.backgroundImage.match(/^url\("(.*)"\)$/)?.[1];
    async function avatar(user, fallback) {
        const src = doc.querySelector('.mes[is_user="' + user + '"] .avatar img').getAttribute('src');
        return await asset(src).catch(() => '') || asset(fallback);
    }
    const [font, user, bot, background] = await Promise.all([
        asset('/webfonts/fa-solid-900.woff2'), avatar(true, '/img/user-default.png'), avatar(false, '/img/ai4.png'),
        // Theme selectors use the transparent background filename to supply their own art.
        url && !url.includes('__transparent') ? asset(url).catch(() => '') : '',
    ]);
    if (background) bg.style.backgroundImage = 'url("' + background + '")';
    for (const img of doc.querySelectorAll('.avatar img')) {
        img.src = img.closest('.mes').getAttribute('is_user') === 'true' ? user : bot;
    }
    const style = doc.createElement('style');
    style.textContent = css.replaceAll(':root', 'html') +
        '@font-face {font-family:"Font Awesome 6 Free";font-weight:900;src:url("' + font + '")}' +
        'html {width:100%;height:100%;position:relative;isolation:isolate}' +
        'body {width:100%;height:100%;isolation:isolate}' +
        '*,*::before,*::after {transition:none!important;animation:none!important}';
    doc.head.append(style);
    return doc;
}

async function rasterize(doc, width, height) {
    const html = new XMLSerializer().serializeToString(doc.documentElement);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height +
        '"><foreignObject width="100%" height="100%">' + html + '</foreignObject></svg>';
    const image = new Image();
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await image.decode();
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 640 / Math.max(width, height));
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = 'white';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/webp', 0.88);
}

export function thumbnailQueue(sample, configure, fallback) {
    const width = innerWidth;
    const height = innerHeight;
    const bg = sample.querySelector('#bg1');
    const avatars = Array.from(sample.querySelectorAll('.avatar img'), img => img.getAttribute('src'));
    const context = getStringHash(JSON.stringify([5, width, height, bg.className, bg.style.backgroundImage, document.documentElement.lang, avatars]));
    const pending = new Map();
    let prepared;
    let running = false;

    async function drain() {
        if (running) return;
        running = true;
        try {
            while (pending.size) {
                const [view, job] = pending.entries().next().value;
                try {
                    await new Promise(resolve => requestAnimationFrame(resolve));
                    if (pending.get(view) !== job) continue;
                    prepared ??= prepare(sample);
                    const base = await prepared;
                    if (pending.get(view) !== job) continue;
                    const doc = base.cloneNode(true);
                    configure(doc, job.theme);
                    if (job.effect) {
                        const portrait = job.effect.photo && job.effect.portrait
                            ? await asset(job.effect.portrait).catch(() => '') : '';
                        decoratePreview(doc, { ...job.effect, portrait });
                    }
                    const css = doc.createElement('style');
                    const embedded = await embedResources(String(job.theme.custom_css || ''));
                    if (pending.get(view) !== job) continue;
                    css.textContent = embedded.css.replaceAll(':root', 'html');
                    doc.head.append(css);
                    const image = await rasterize(doc, width, height);
                    if (pending.get(view) !== job) continue;
                    display(view, image, 'generated');
                    // A theme can be visible in both the folder cover and the grid.
                    for (const [other, queued] of pending) {
                        if (other !== view && queued.key === job.key && queued.version === job.version) {
                            display(other, image, 'shared');
                            pending.delete(other);
                        }
                    }
                    if (embedded.complete) await cache.setItem(job.key, { version: job.version, image }).catch(console.warn);
                } catch (error) {
                    console.warn('Theme thumbnail unavailable', error);
                    if (pending.get(view) === job) fallback(view);
                } finally {
                    if (pending.get(view) === job) pending.delete(view);
                }
            }
        } finally {
            running = false;
        }
    }

    function display(view, image, origin) {
        const img = new Image();
        img.alt = '';
        img.src = image;
        view.dataset.preview = origin;
        view.replaceChildren(img);
    }

    const active = new Set();
    async function request(view, theme) {
        if (active.has(view) || view.firstChild) return;
        active.add(view);
        const key = keyFor(theme.name);
        const effect = previewEffect(theme);
        const version = getStringHash(context + JSON.stringify([theme, effect]));
        const stored = await cache.getItem(key).catch(() => null);
        if (!active.has(view)) return;
        if (stored?.version === version && stored.image) {
            display(view, stored.image, 'cached');
        } else {
            pending.set(view, { key, version, theme, effect });
            drain();
        }
    }

    function cancel(view) {
        active.delete(view);
        pending.delete(view);
    }

    function clear() {
        active.clear();
        pending.clear();
    }
    return { request, cancel, clear };
}
