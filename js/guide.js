// The built-in five-page manual: a small comic drawn as SVG, so the shelf is never empty on first run.
import { makeZip } from './zip.js';
import { zipBook } from './import.js';
const INK = '#1b1220', PINK = '#f4b3bf', BLUE = '#2438c7', W = '#fff';
const t = (x, y, s, txt, o = '') => `<text x="${x}" y="${y}" font-size="${s}" font-weight="800" ${o}>${txt}</text>`;
const face = (x, y, r, mouth) => `<g transform="translate(${x} ${y}) scale(${r / 100})" stroke="${INK}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round">
<path d="M-105 190Q-90 100 0 100T105 190V260H-105Z" fill="${BLUE}"/><circle r="100" fill="#ffe3d3"/>
<path d="M-108 15C-125-130 120-150 108 15C92-20 78-38 60-52C40-30-5-22-28-58C-48-28-85-20-108 15Z" fill="${INK}"/>
<ellipse cx="-38" cy="16" rx="9" ry="17" fill="${INK}"/><ellipse cx="38" cy="16" rx="9" ry="17" fill="${INK}"/>
<path d="M-70 44h20M50 44h20" stroke="${PINK}" stroke-width="12"/><path d="${mouth}" fill="#c93a4d"/></g>`;
const SMILE = 'M-22 50Q0 82 22 50Z', OPEN = 'M-16 48Q0 40 16 48Q18 84 0 84T-16 48Z';
const page = (w, h, body, bg = W) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="PingFang SC,Hiragino Sans GB,Noto Sans CJK SC,sans-serif" fill="${INK}">
<defs><pattern id="d" width="18" height="18" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="9" cy="9" r="4.2" fill="${INK}" opacity=".2"/></pattern></defs><rect width="${w}" height="${h}" fill="${bg}"/>${body}</svg>`;
const box = (x, y, w, h, fill = W, tone) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>${tone ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#d)"/>` : ''}<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="${INK}" stroke-width="8"/>`;
const say = (x, y, rx, ry, lines, s = 40) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${W}" stroke="${INK}" stroke-width="7"/>` + lines.map((l, i) => t(x, y + (i - (lines.length - 1) / 2) * s * 1.35 + s * .35, s, l, 'text-anchor="middle"')).join('');
const mid = 'text-anchor="middle"';
const pages = [
  page(1000, 1400, `<rect y="560" width="1000" height="840" fill="url(#d)"/>${face(500, 860, 300, SMILE)}<path d="M0 0H1000V400L0 500Z" fill="${W}"/>${t(500, 210, 150, '怎么看漫画', mid)}${t(500, 320, 52, '五页说明，翻一翻就会', mid)}`, PINK),
  page(1000, 1400, box(50, 50, 900, 800) + `<rect x="54" y="54" width="250" height="792" fill="${PINK}"/><rect x="696" y="54" width="250" height="792" fill="${PINK}"/><path d="M304 54V846M696 54V846" stroke="${INK}" stroke-width="6" stroke-dasharray="20 14"/>${t(179, 440, 54, '点左边', mid)}${t(179, 510, 44, '翻页', mid)}${t(821, 440, 54, '点右边', mid)}${t(821, 510, 44, '翻页', mid)}${t(500, 440, 54, '点中间', mid)}${t(500, 510, 44, '显示菜单', mid)}` + box(50, 890, 900, 460, PINK, 1) + face(250, 1130, 105, OPEN) + say(640, 1110, 270, 140, ['左右滑动', '也能翻页'])),
  page(1000, 1400, box(50, 50, 900, 560, BLUE) + face(760, 340, 130, SMILE) + say(330, 300, 240, 160, ['双指放大', '看细节'], 48) + box(50, 650, 430, 700) + t(265, 960, 58, '双击中间', mid) + t(265, 1040, 46, '放大 / 还原', mid) + box(520, 650, 430, 700, PINK, 1) + `<rect x="560" y="910" width="350" height="190" fill="${W}"/>` + t(735, 985, 58, '放大后', mid) + t(735, 1060, 46, '单指拖动', mid)),
  page(2000, 1400, box(50, 50, 1900, 1300, PINK, 1) + `<rect x="330" y="150" width="1340" height="250" fill="${W}" stroke="${INK}" stroke-width="8"/>${t(1000, 260, 90, '这是一张跨页大图', mid)}${t(1000, 350, 48, '横屏整张显示，竖屏自动拆成两半', mid)}` + face(480, 880, 220, SMILE) + face(1520, 880, 220, OPEN) + say(1000, 800, 230, 150, ['横着拿', '看双页'], 56)),
  page(1000, 1400, box(50, 50, 900, 620, W) + t(500, 230, 62, '日漫从右往左翻', mid) + t(500, 330, 62, '国漫从左往右翻', mid) + t(500, 430, 62, '条漫往下滑', mid) + t(500, 560, 44, '菜单里可以随时切换，每套漫画分别记住', mid) + box(50, 710, 900, 640, PINK, 1) + face(710, 1010, 170, OPEN) + say(290, 960, 215, 170, ['点「导入」', '放进你的漫画', '开始吧！'], 46)),
];
export async function addGuide() {
  const files = pages.map((s, i) => ({ name: `${i + 1}.svg`, blob: new Blob([s], { type: 'image/svg+xml' }) }));
  const [b] = await zipBook('怎么看漫画', await makeZip(files), undefined, false, { dir: 'ltr' });
  return b;
}
