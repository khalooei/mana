'use strict';

const translations = {
  fa: {
    navFeatures: 'امکانات', navInstall: 'نصب', platform: 'GNOME Shell 50',
    headline: 'راحت حرف بزن.', headlineAccent: 'متنش را بگیر.',
    heroDescription: 'دستیار صوتی شناور برای دسکتاپ GNOME. با یک کلیک ضبط کن و با مکث متن را بگیر. رونویسی زنده یا فایل صوتی را با سرویس دلخواهت به متن تبدیل کن.',
    download: 'دانلود برای GNOME', setup: 'راهنمای نصب', credit: 'توسعه‌دهنده: Mohammad Khalooei',
    preview: 'پیش‌نمایش تعاملی دایره', idle: 'آماده', recording: 'ضبط', transcribing: 'تبدیل به متن',
    floating: 'دایره را هر جا خواستی بگذار', floatingCopy: 'دایره را بین نمایشگرها جابه‌جا کن یا وضعیت و تنظیمات Mana را در نوار بالای GNOME ببین.',
    provider: 'سرویس خودت را انتخاب کن', providerCopy: 'سرویس محلی یا میزبانی‌شدهٔ سازگار با OpenAI را انتخاب کن و اتصال را از تنظیمات بسنج.',
    languages: 'به زبان خودت کار کن', languagesCopy: 'رابط به فارسی، انگلیسی، عربی و چینی ساده‌شده است. زبان گفتار جداگانه تنظیم می‌شود.',
    setupTitle: 'نصب روی GNOME', setupDescription: 'بستهٔ ZIP و نصب‌کننده را در Downloads ذخیره کن. دستور زیر را اجرا کن، سپس یک‌بار از نشست GNOME خارج شو و دوباره وارد شو. دایره خودکار ظاهر می‌شود.',
    terminal: 'ترمینال', copy: 'کپی دستور', installer: 'دانلود نصب‌کننده ↗', noSudo: 'بدون sudo اجرا کن',
    dependencies: 'پیش‌نیازهای اوبونتو', dependenciesCopy: 'در Ubuntu 26.04، پیش‌نیازهای نصب‌نشده را پیش از اجرای نصب‌کننده نصب کن.',
    pause: 'توقف حرکت', resume: 'پخش حرکت', copied: 'کپی شد', copyFailed: 'دستور انتخاب شد',
  },
  en: { pause: 'Pause motion', resume: 'Play motion', copied: 'Copied', copyFailed: 'Command selected' },
};

const translated = [...document.querySelectorAll('[data-i18n]')];
const english = new Map(translated.map(node => [node.dataset.i18n, node.textContent]));
const languageButton = document.querySelector('#language');
const animationButton = document.querySelector('#animation');
const copyButton = document.querySelector('#copy');
const showcase = document.querySelector('#showcase');
const modeButtons = [...showcase.querySelectorAll('[data-mode]')];
const canvas = document.querySelector('#orb');
const context = canvas.getContext('2d');
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
let language = 'en';
let mode = 'idle';
let paused = motionPreference.matches;
let visible = true;
let request = 0;
let previous = 0;
let phase = 0.95;
let copyTimer = 0;

const palettes = {
  idle: { colors: ['#cb61ff', '#4ce4ff', '#4c5efc'], speed: 1.3, energy: 0.4 },
  recording: { colors: ['#ff6496', '#56eaff', '#a94cfa'], speed: 3.05, energy: 1 },
  transcribing: { colors: ['#8f7eff', '#50edf8', '#487cfb'], speed: 4, energy: 0.86 },
};
const turn = Math.PI * 2;

function translate(key) {
  return translations[language][key] ?? english.get(key);
}

function updateMotionButton() {
  animationButton.textContent = translate(paused ? 'resume' : 'pause');
  animationButton.setAttribute('aria-pressed', String(paused));
}

function setLanguage(next) {
  language = next;
  document.documentElement.lang = language;
  document.documentElement.dir = language === 'fa' ? 'rtl' : 'ltr';
  languageButton.textContent = language === 'fa' ? 'English' : 'فارسی';
  languageButton.setAttribute('aria-label', language === 'fa' ? 'Show in English' : 'نمایش به فارسی');
  for (const node of translated)
    node.textContent = translate(node.dataset.i18n);
  updateMotionButton();
}

function shade(color, opacity) {
  return `${color}${Math.round(opacity * 255).toString(16).padStart(2, '0')}`;
}

function circle(x, y, radius) {
  context.beginPath();
  context.arc(x, y, radius, 0, turn);
}

function glow(x, y, radius, stops) {
  const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
  for (const [offset, color] of stops)
    gradient.addColorStop(offset, color);
  context.fillStyle = gradient;
  circle(x, y, radius);
  context.fill();
}

function ribbon(angle, shape, tint, energy, stretch) {
  context.save();
  context.rotate(angle);
  context.scale(stretch, 1);
  const gradient = context.createLinearGradient(-100, 66, 118, -101);
  gradient.addColorStop(0, shade(tint, 0.03));
  gradient.addColorStop(0.36, shade(tint, 0.29 + energy * 0.13));
  gradient.addColorStop(0.62, shade(tint, 0.79));
  gradient.addColorStop(1, shade(tint, 0.17));
  context.fillStyle = gradient;
  context.beginPath();
  context.moveTo(-135, shape + 17);
  context.bezierCurveTo(-97, -104, 32, -165, 119, -83);
  context.bezierCurveTo(186, 8, 49, 68 + shape, -27, 42);
  context.bezierCurveTo(-77, 21, -93, shape - 7, -135, shape + 17);
  context.fill();
  context.restore();
}

function paint() {
  if (!context)
    return;
  const { colors: [violet, cyan, blue], energy } = palettes[mode];
  const breath = Math.sin(phase * 1.8);
  const radius = 125 + breath * (3 + 6 * energy);
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.save();
  context.translate(260 + Math.sin(phase * 1.25) * (6 + energy * 9), 260 + Math.cos(phase * 1.4) * (5 + energy * 6));
  glow(-21, -7, 238, [[0, shade(violet, 0.31)], [0.54, shade(violet, 0.42)], [0.75, shade(violet, 0.14)], [1, shade(violet, 0)]]);
  glow(25, 14, 204, [[0, shade(cyan, 0.31)], [0.56, shade(cyan, 0.24)], [0.76, shade(cyan, 0.09)], [1, shade(cyan, 0)]]);
  context.save();
  circle(0, 0, radius);
  context.clip();
  glow(-15, -22, 195, [[0, '#25213f'], [0.60, '#141530'], [0.8, '#101026'], [1, '#201d42']]);
  context.globalCompositeOperation = 'lighter';
  ribbon(-0.64 + phase * 0.34, 21 * Math.sin(phase + 0.5), violet, energy, 1.02);
  ribbon(1.50 + phase * 0.34 + 0.36 * Math.cos(phase * 1.24), 13 * Math.sin(phase * 1.6), cyan, energy, 0.86);
  ribbon(3.30 + phase * 0.34 + 0.28 * Math.sin(phase * 1.7), 26 * Math.cos(phase * 1.1), blue, energy, 1.04);
  glow(Math.sin(phase * 1.5) * 10, Math.cos(phase * 1.7) * 9, 68 + breath * 5, [[0, '#effdffe5'], [0.18, '#effdff8f'], [0.44, shade(cyan, 0.47)], [1, shade(cyan, 0)]]);
  context.globalCompositeOperation = 'source-over';
  glow(-67, -92, 125, [[0, '#fbf1ff3d'], [1, '#fbf1ff00']]);
  context.restore();

  const rim = context.createLinearGradient(-80, -103, 86, 130);
  rim.addColorStop(0, '#fbf3ffa5');
  rim.addColorStop(0.26, shade(violet, 0.78));
  rim.addColorStop(0.56, shade(blue, 0.47));
  rim.addColorStop(0.86, shade(cyan, 0.7));
  rim.addColorStop(1, '#effaff78');
  context.lineWidth = 1.8;
  context.strokeStyle = rim;
  circle(0, 0, radius - 0.7);
  context.stroke();
  if (mode !== 'idle') {
    context.lineWidth = 2;
    context.lineCap = 'round';
    context.beginPath();
    context.arc(0, 0, radius + 14, phase * 1.18, phase * 1.18 + 1.28);
    context.strokeStyle = shade(cyan, 0.74);
    context.stroke();
    context.beginPath();
    context.arc(0, 0, radius + 23, phase * 1.18 + 2.65, phase * 1.18 + 3.52);
    context.strokeStyle = shade(violet, 0.71);
    context.stroke();
  }
  context.restore();
}

function animate(now) {
  if (previous)
    phase += Math.min((now - previous) / 1000, 0.055) * palettes[mode].speed;
  previous = now;
  paint();
  request = requestAnimationFrame(animate);
}

function syncMotion() {
  if (!paused && visible && !document.hidden && context) {
    if (!request) {
      previous = 0;
      request = requestAnimationFrame(animate);
    }
  } else if (request) {
    cancelAnimationFrame(request);
    request = 0;
  }
}

languageButton.addEventListener('click', () => setLanguage(language === 'en' ? 'fa' : 'en'));
animationButton.addEventListener('click', () => {
  paused = !paused;
  updateMotionButton();
  syncMotion();
});
for (const button of modeButtons) {
  button.addEventListener('click', () => {
    mode = button.dataset.mode;
    showcase.dataset.state = mode;
    for (const option of modeButtons)
      option.setAttribute('aria-pressed', String(option === button));
    paint();
  });
}

copyButton.addEventListener('click', async () => {
  const command = document.querySelector('#command');
  let copied = false;
  try {
    await navigator.clipboard.writeText(command.textContent);
    copied = true;
  } catch {
    const range = document.createRange();
    range.selectNodeContents(command);
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    copied = document.execCommand('copy');
    if (copied)
      selection.removeAllRanges();
  }
  copyButton.textContent = translate(copied ? 'copied' : 'copyFailed');
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => { copyButton.textContent = translate('copy'); }, 2000);
});

const bundled = document.documentElement.hasAttribute('data-bundled');
for (const link of document.querySelectorAll('[data-file]')) {
  if (bundled)
    link.href = `downloads/${link.dataset.file}`;
  else if (location.protocol === 'file:')
    link.href = link.dataset.file === 'install.sh' ? '../install.sh' : `../dist/${link.dataset.file}`;
  link.download = link.dataset.file;
}

if ('IntersectionObserver' in window) {
  new IntersectionObserver(entries => {
    visible = entries[0].isIntersecting;
    syncMotion();
  }).observe(showcase);
}
motionPreference.addEventListener('change', event => {
  paused = event.matches;
  updateMotionButton();
  syncMotion();
});
document.addEventListener('visibilitychange', syncMotion);
updateMotionButton();
paint();
syncMotion();
