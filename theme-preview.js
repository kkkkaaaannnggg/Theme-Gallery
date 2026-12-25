import { embedResources, thumbnailQueue } from './theme-thumbnail.js';
import { decoratePreview, previewEffect } from './theme-preview-effects.js';
import { characters, getThumbnailUrl, this_chid, user_avatar } from '../../../../script.js';
import { accountStorage } from '../../../util/AccountStorage.js';
import { callGenericPopup, POPUP_RESULT, POPUP_TYPE } from '../../../popup.js';

const colors = {
    main_text: 'Body', italics_text: 'Em', underline_text: 'Underline', quote_text: 'Quote',
    blur_tint: 'BlurTint', chat_tint: 'ChatTint', user_mes_blur_tint: 'UserMesBlurTint',
    bot_mes_blur_tint: 'BotMesBlurTint', shadow: 'Shadow', border: 'Border',
};

function configure(doc, t) {
    const style = doc.documentElement.style;
    for (const [key, variable] of Object.entries(colors)) {
        const value = t[key + '_color'];
        if (CSS.supports('color', value)) style.setProperty('--SmartTheme' + variable + 'Color', value);
    }
    for (const [key, variable] of Object.entries({ font_scale: 'fontScale', blur_strength: 'blurStrength', shadow_width: 'shadowWidth', chat_width: 'sheldWidth' })) {
        if (Number.isFinite(t[key])) style.setProperty('--' + variable, t[key] + (key === 'chat_width' ? 'vw' : ''));
    }
    const flags = {
        'bubblechat': t.chat_display === 1, 'documentstyle': t.chat_display === 2,
        'big-avatars': t.avatar_style === 1, 'square-avatars': t.avatar_style === 2, 'rounded-avatars': t.avatar_style === 3,
        'no-blur': t.fast_ui_mode, 'noShadows': t.noShadows, 'waifuMode': t.waifuMode,
        'no-timer': !t.timer_enabled, 'no-timestamps': !t.timestamps_enabled,
        'no-modelIcons': !t.timestamp_model_icon, 'no-tokenCount': !t.message_token_count_enabled,
        'no-mesIDDisplay': !t.mesIDDisplay_enabled, 'hideChatAvatars': t.hideChatAvatars_enabled,
        'expandMessageActions': t.expand_message_actions, 'swipeAllMessages': t.show_swipe_num_all_messages,
        'reduced-motion': t.reduced_motion,
    };
    for (const [key, enabled] of Object.entries(flags)) doc.body.classList.toggle(key, !!enabled);
    doc.querySelector('#send_form').classList.toggle('compact', !!t.compact_input_area);
}

export function previewAvatars() {
    const character = characters[this_chid]?.avatar;
    const fallback = characters.find(c => c?.avatar === 'default_Seraphina.png')?.avatar;
    const file = character && character !== 'none' ? character : fallback;
    return {
        user: accountStorage.getItem('themeGallery.avatar.user') ||
            (user_avatar ? getThumbnailUrl('persona', user_avatar) : '/img/user-default.png'),
        bot: accountStorage.getItem('themeGallery.avatar.bot') ||
            (file ? getThumbnailUrl('avatar', file) : '/img/ai4.png'),
    };
}

// Keep real messages and the active theme's custom stylesheet out of the sample.
function sampleDocument() {
    const doc = document.implementation.createHTMLDocument('');
    doc.documentElement.lang = document.documentElement.lang;
    doc.head.innerHTML = `<meta name="referrer" content="no-referrer">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; base-uri 'none'; form-action 'none'">`;
    for (const link of document.head.querySelectorAll('link[rel="stylesheet"]')) {
        if (new URL(link.href).origin !== location.origin || !/^\/(style\.css|css\/|webfonts\/)/.test(new URL(link.href).pathname)) continue;
        doc.head.append(link.cloneNode(false));
    }
    doc.body.innerHTML = `
        <div id="top-bar"></div><div id="top-settings-holder"></div>
        <div id="sheld">
            <div id="chat"></div>
            <div id="form_sheld"><div id="send_form"><div id="nonQRFormItems">
                <div id="leftSendForm" class="alignContentCenter"><div id="options_button" class="fa-solid fa-bars interactable"></div></div>
                <textarea id="send_textarea" class="mdHotkeys" placeholder="메시지 입력"></textarea>
                <div id="rightSendForm" class="alignContentCenter"><div id="send_but" class="fa-solid fa-paper-plane interactable"></div></div>
            </div></div></div>
        </div>`;
    const extensions = document.querySelector('#extensionsMenuButton');
    if (extensions) doc.querySelector('#leftSendForm').append(extensions.cloneNode(false));
    doc.body.prepend(document.querySelector('#bg1').cloneNode(false));
    for (const icon of document.querySelectorAll('#top-settings-holder > .drawer > .drawer-toggle > .drawer-icon')) {
        const drawer = icon.closest('.drawer').cloneNode(false);
        const toggle = icon.parentElement.cloneNode(false);
        const copy = icon.cloneNode(false);
        copy.classList.remove('openIcon');
        copy.classList.add('closedIcon');
        toggle.append(copy);
        drawer.append(toggle);
        doc.querySelector('#top-settings-holder').append(drawer);
    }

    const lines = [
        '<em>창가에 기대 하늘을 올려다본다.</em> <q>“오늘 밤에는 구름이 전부 걷힌대.”</q>',
        '그럼 우리 오랜만에 별 보러 갈까?',
        '<em>루나는 기다렸다는 듯 고개를 끄덕였다.</em></p><p><q>“좋아! 그때 올라갔던 언덕 기억나? 거기서 보면 은하수까지 보일 거야.”</q>',
        '기억나지. <strong>여덟 시</strong>에 시계탑 앞에서 만나자. 담요는 내가 챙길게.',
        '<q>“그럼 나는 따뜻한 코코아를 가져갈게.”</q></p><p><em>그녀가 웃으며 작은 손가락을 내밀었다.</em> <q>“늦으면 안 돼?”</q>',
    ];
    const avatars = previewAvatars();
    lines.forEach((line, i) => {
        const user = i % 2 === 1;
        const name = user ? '나' : 'Luna';
        const msg = doc.importNode(document.querySelector('#message_template .mes'), true);
        msg.setAttribute('mesid', String(i));
        msg.setAttribute('ch_name', name);
        msg.setAttribute('is_user', String(user));
        msg.setAttribute('is_system', 'false');
        msg.classList.toggle('last_mes', i === lines.length - 1);
        msg.classList.toggle('swipes_visible', i === lines.length - 1);
        msg.querySelector('.swipes-counter').textContent = '1\u200b/\u200b1';
        msg.setAttribute('force_avatar', 'false');
        msg.setAttribute('swipeid', '0');
        msg.querySelector('.avatar img').src = user ? avatars.user : avatars.bot;
        msg.querySelector('.name_text').textContent = name;
        msg.querySelector('.mesIDDisplay').textContent = '#' + i;
        msg.querySelector('.timestamp').textContent = '19:0' + i;
        msg.querySelector('.mes_text').innerHTML = '<p>' + line + '</p>';
        doc.querySelector('#chat').append(msg);
    });
    return doc;
}

// Rebuild only plain text and formatting in the expanded preview. Never cache chat text
// or copy interactive elements, attributes, external media, or message styles.
function conversation(sample) {
    const rows = Array.from(document.querySelectorAll('#chat > .mes[is_system="false"]'))
        .filter(row => !row.querySelector('.welcomePanel') && row.querySelector('.mes_text')?.textContent.trim())
        .slice(-6);
    if (!rows.length) return null;
    const doc = sample.cloneNode(true);
    const chat = doc.querySelector('#chat');
    const templates = { true: chat.querySelector('[is_user="true"]'), false: chat.querySelector('[is_user="false"]') };
    chat.replaceChildren();
    function copyText(from, to) {
        for (const child of from.childNodes) {
            if (child.nodeType === Node.TEXT_NODE) {
                to.append(child.textContent);
            } else if (child.nodeType === Node.ELEMENT_NODE && !child.matches('style,script,iframe,button,svg,object')) {
                if (child.matches('p,br,q,em,strong,b,i,u,s,del,code,pre,blockquote,ul,ol,li,hr,small,mark,h1,h2,h3,h4')) {
                    const tag = doc.createElement(child.localName);
                    to.append(tag);
                    copyText(child, tag);
                } else {
                    copyText(child, to);
                }
            }
        }
    }
    for (const row of rows) {
        const msg = templates[String(row.getAttribute('is_user') === 'true')].cloneNode(true);
        for (const flag of ['last_mes', 'swipes_visible', 'last_swipe']) msg.classList.toggle(flag, row.classList.contains(flag));
        for (const attr of ['mesid', 'swipeid', 'ch_name']) msg.setAttribute(attr, row.getAttribute(attr) || '');
        for (const selector of ['.name_text', '.timestamp', '.mesIDDisplay', '.swipes-counter', '.mes_timer', '.tokenCounterDisplay']) {
            msg.querySelector(selector).textContent = row.querySelector(selector)?.textContent || '';
        }
        const text = msg.querySelector('.mes_text');
        text.replaceChildren();
        copyText(row.querySelector('.mes_text'), text);
        chat.append(msg);
    }
    return doc;
}

function source(sample, theme) {
    const doc = sample.cloneNode(true);
    configure(doc, theme);
    decoratePreview(doc, previewEffect(theme));
    const css = doc.createElement('style');
    css.id = 'custom-style';
    // srcdoc reparses raw style text. Prevent a closing tag from escaping the style element.
    css.textContent = String(theme.custom_css || '').replace(/<(?=\/style)/gi, '\\3c ');
    doc.head.append(css);
    return '<!doctype html>' + doc.documentElement.outerHTML;
}

export function createPreviews(grid) {
    const sample = sampleDocument();
    const themes = new WeakMap();
    const resize = new ResizeObserver(entries => {
        for (const { target, contentRect } of entries) {
            const frame = target.querySelector('iframe');
            if (!frame) continue;
            const scale = Math.min(contentRect.width / innerWidth, contentRect.height / innerHeight);
            frame.style.width = innerWidth + 'px';
            frame.style.height = innerHeight + 'px';
            frame.style.transform = 'translate(-50%, -50%) scale(' + scale + ')';
        }
    });

    function mount(view, content = sample, expanded = false) {
        if (view.firstChild) return;
        const frame = document.createElement('iframe');
        frame.setAttribute('sandbox', 'allow-same-origin');
        frame.setAttribute('aria-hidden', 'true');
        frame.tabIndex = -1;
        frame.style.cssText = 'background:white;position:absolute;top:50%;left:50%;border:0;pointer-events:none;transform:scale(0)';
        const theme = themes.get(view);
        if (expanded) frame.style.pointerEvents = 'auto';
        const raw = String(theme.custom_css || '');
        const assets = embedResources(raw);
        frame.addEventListener('load', async () => {
            const { css } = await assets;
            const doc = frame.contentDocument;
            if (!doc || !frame.isConnected) return;
            if (css !== raw) doc.querySelector('#custom-style').textContent = css;
            if (content !== sample) {
                const chat = doc.querySelector('#chat');
                await doc.fonts.ready;
                if (chat) chat.scrollTop = chat.scrollHeight;
            }
        }, { once: true });
        frame.srcdoc = source(content, theme);
        view.append(frame);
        resize.observe(view);
    }

    const thumbnails = thumbnailQueue(sample, configure, mount);
    const observer = new IntersectionObserver(entries => {
        for (const { target, isIntersecting } of entries) {
            if (isIntersecting) thumbnails.request(target, themes.get(target));
            else {
                thumbnails.cancel(target);
                if (!target.querySelector('iframe')) continue;
                resize.unobserve(target);
                target.replaceChildren();
            }
        }
    }, { root: grid, rootMargin: '160px' });

    function create(theme, image) {
        const view = document.createElement('div');
        view.className = 'view';
        view.style.aspectRatio = image ? '16/9' : innerWidth + '/' + innerHeight;
        if (image) {
            const img = new Image();
            img.alt = '';
            img.src = image;
            view.append(img);
        } else {
            themes.set(view, theme);
            observer.observe(view);
        }
        return view;
    }

    async function enlarge(theme) {
        const host = document.createElement('div');
        host.style.height = '100%';
        const root = host.attachShadow({ mode: 'open' });
        const view = document.createElement('div');
        view.style.cssText = 'position:relative;overflow:hidden;height:100%';
        root.append(view);
        themes.set(view, theme);
        let toggle;
        if (document.querySelector('#chat > .mes[is_system="false"]:not(:has(.welcomePanel)) .mes_text')) {
            toggle = document.createElement('button');
            toggle.type = 'button';
            toggle.className = 'menu_button';
            toggle.style.cssText = 'width:auto;white-space:nowrap;font-size:13px';
            toggle.textContent = '현재 대화 보기';
            let showingChat = false;
            toggle.onclick = () => {
                const live = showingChat ? null : conversation(sample);
                if (!showingChat && !live) {
                    toggle.textContent = '대화가 없습니다';
                    return;
                }
                showingChat = !showingChat;
                toggle.textContent = showingChat ? '예시 대화 보기' : '현재 대화 보기';
                view.replaceChildren();
                resize.unobserve(view);
                mount(view, showingChat ? live : sample, true);
            };
        }
        mount(view, sample, true);
        try {
            return await callGenericPopup(host, POPUP_TYPE.CONFIRM, '', {
                large: true, okButton: '이 테마 적용', cancelButton: '닫기', defaultResult: POPUP_RESULT.NEGATIVE,
                onOpen: popup => {
                    popup.dlg.style.width = '90vw';
                    if (toggle) popup.buttonControls.prepend(toggle);
                },
            });
        } finally {
            resize.unobserve(view);
        }
    }

    function clear() {
        thumbnails.clear();
        observer.disconnect();
        resize.disconnect();
    }
    return { create, enlarge, clear };
}

