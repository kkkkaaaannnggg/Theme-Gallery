import { characters, this_chid } from '../../../../script.js';
import { linkedScripts } from './theme-scripts.js';
import { accountStorage } from '../../../util/AccountStorage.js';

// Only mirror the visual layer of a linked theme. Imported code never runs in the gallery.
export function previewEffect(theme) {
    if (!/atlas/i.test(theme.name) || !theme.custom_css?.includes('.at-star') ||
        !linkedScripts(theme.name).some(s => /atlas/i.test(s.name))) return null;

    const actor = characters[this_chid] || characters.find(c => c?.avatar === 'default_Seraphina.png');
    const file = actor?.avatar;
    const mode = localStorage.getItem('atlas.time') || 'night';
    const hour = new Date().getHours();
    const auto = hour < 5 || hour >= 20 ? 'night' : hour < 7 ? 'dawn' : hour < 18 ? 'day' : 'dusk';
    return {
        type: 'atlas', version: 2,
        sky: mode === 'auto' ? auto : ['day', 'dawn', 'dusk'].includes(mode) ? mode : 'night',
        auto: mode === 'auto',
        photo: localStorage.getItem('atlas.photo') !== '0',
        raw: localStorage.getItem('atlas.raw') === '1',
        position: Number(localStorage.getItem('atlas.pos.' + file) ?? 12) || 0,
        portrait: !accountStorage.getItem('themeGallery.avatar.bot') && file && file !== 'none'
            ? '/characters/' + encodeURIComponent(file) : '',
        name: actor?.name || 'Luna',
    };
}

const skies = {
    night: ['n', 'moon', 1], dawn: ['w', 'cloud-sun', 0.5],
    day: ['y', 'sun', 0], dusk: ['k', 'mountain-sun', 0.3],
};

function starField(doc, opacity, portrait) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(innerWidth, 2048);
    canvas.height = Math.round(canvas.width * innerHeight / innerWidth);
    const ctx = canvas.getContext('2d');
    let seed = 20261222;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < canvas.width * canvas.height / 900; i++) {
        const x = random();
        const y = random();
        const covered = portrait && (innerWidth <= 1000 ? y < 0.3 : x < 0.32);
        const size = random() ** 9;
        ctx.globalAlpha = (0.2 + size * 0.75) * (covered ? 0.08 : x > 0.55 && x < 0.96 ? 0.12 : 1);
        ctx.fillStyle = i % 3 ? '#eef5ff' : '#ffe6c0';
        ctx.beginPath();
        ctx.arc(x * canvas.width, y * canvas.height, 0.45 + size, 0, Math.PI * 2);
        ctx.fill();
    }
    const dust = doc.createElement('div');
    dust.className = 'at-el at-dust';
    dust.style.background = 'url("' + canvas.toDataURL() + '") center / cover';
    dust.style.opacity = String(opacity);
    return dust;
}

function constellation(msg) {
    const positions = [66, 47, 61, 40, 57, 70, 50, 63, 43, 55, 68, 46, 59];
    const index = Number(msg.getAttribute('mesid')) || 0;
    const x = positions[index % positions.length];
    const next = positions[(index + 1) % positions.length];
    msg.insertAdjacentHTML('afterbegin', `
        <svg class="at-line" viewBox="0 0 100 100" preserveAspectRatio="none"><line x1="${x}" x2="${next}" y1="0" y2="100"/></svg>
        <i class="at-star" style="--sx:${x}"></i>`);
    const name = msg.querySelector('.name_text');
    name.insertAdjacentHTML('beforebegin', '<span class="fi-meta at-id"></span>');
    name.insertAdjacentHTML('afterend', '<span class="fi-meta"></span>');
    name.previousElementSibling.append(msg.querySelector('.mesIDDisplay'));
    name.nextElementSibling.append(msg.querySelector('.mes_timer'), msg.querySelector('.tokenCounterDisplay'));
}

export function decoratePreview(doc, effect) {
    if (effect?.type !== 'atlas') return;
    const { sky, photo, position, raw, portrait, name, auto } = effect;
    const [layer, icon, opacity] = skies[sky];
    const body = doc.body;
    body.classList.add('at-on', sky === 'night' ? 'at-moonup' : 'at-' + sky);
    body.classList.toggle('at-nophoto', !photo);
    body.classList.toggle('at-raw', raw);
    body.style.setProperty('--at-moonop', sky === 'night' ? '1' : '0');
    body.insertAdjacentHTML('afterbegin', `
        <div class="at-el at-skies"><i class="${layer}" style="opacity:1"></i></div>
        <div class="at-el at-ph"><div class="img"></div></div>
        <div class="at-el at-nm"><div class="n"></div><div class="s"></div></div>`);
    const messages = doc.querySelectorAll('#chat .mes');
    const bot = doc.querySelector('.mes[is_user="false"]');
    const src = portrait || (bot || doc).querySelector('.avatar img')?.getAttribute('src');
    const image = doc.querySelector('.at-ph .img');
    if (photo && src) image.style.backgroundImage = 'url("' + src + '")';
    image.style.backgroundPositionY = position + '%';
    doc.querySelector('.at-nm .n').textContent = bot?.querySelector('.name_text')?.textContent || name;
    doc.querySelector('.at-nm .s').textContent = '별 ' + (Number(messages[messages.length - 1]?.getAttribute('mesid')) + 1 || messages.length) + '개';
    doc.querySelector('#send_textarea').placeholder = '다음 별';
    doc.querySelector('#top-settings-holder').insertAdjacentHTML('beforeend', `
        <div class="at-el at-homeTab"></div>
        <div class="at-el at-md fa-solid fa-${auto ? 'clock' : icon}"></div>
        <div class="at-el at-pt fa-solid fa-image"></div>`);
    if (opacity) body.prepend(starField(doc, opacity, photo));
    messages.forEach(constellation);
}
