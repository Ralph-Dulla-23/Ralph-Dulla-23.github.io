import { saveCalendarPng } from '../services/calendarDownload.js';

/** Self-contained, opt-in Year in Books & Games card. No external images, notes or identifiers. */
const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const number = (v) => (Number.isFinite(Number(v)) ? Math.round(Math.max(0, Number(v))) : 0);

const REWIND_THEMES = {
  night: {
    bgStart: '#1F1512',
    bgEnd: '#3B2922',
    orb1: '#E8A84C',
    orb2: '#A9492F',
    ink: '#F6EBDA',
    muted: '#C6B09A',
    divider: '#6E574A',
    booksAccent: '#E8A84C',
    gamesAccent: '#F2E7D2',
    cardFill: '#30211B',
    cardStroke: '#5A4236',
    footer: '#9E8978',
    headFont: 'Georgia, serif',
  },
  paper: {
    bgStart: '#F6EEDF',
    bgEnd: '#EDE0C7',
    orb1: '#A4481F',
    orb2: '#3F6B5B',
    ink: '#2E2420',
    muted: '#695A4E',
    divider: '#C7B69E',
    booksAccent: '#A4481F',
    gamesAccent: '#3F6B5B',
    cardFill: '#FFFAF0',
    cardStroke: '#2E2420',
    footer: '#695A4E',
    headFont: 'Georgia, serif',
  },
  pop: {
    bgStart: '#FFE58A',
    bgEnd: '#FFD866',
    orb1: '#FF9EBB',
    orb2: '#7FD1C1',
    ink: '#1C1326',
    muted: '#3A2E47',
    divider: '#D6B756',
    booksAccent: '#B81D5B',
    gamesAccent: '#1A7F72',
    cardFill: '#FFFFFF',
    cardStroke: '#1C1326',
    footer: '#4E4259',
    headFont: 'Arial, sans-serif',
  },
};

export function buildRewindSvg(rewind, theme = 'night') {
  const y = String(rewind?.year || new Date().getFullYear());
  if (!/^\d{4}$/.test(y)) throw new Error('Invalid rewind year.');
  const p = REWIND_THEMES[theme] || REWIND_THEMES.night;
  const books = number(rewind?.booksCompleted);
  const games = number(rewind?.gamesCompleted);
  const pages = number(rewind?.pages);
  const reading = number(rewind?.bookMinutes);
  const gaming = number(rewind?.gameMinutes);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${p.bgStart}"/><stop offset="1" stop-color="${p.bgEnd}"/></linearGradient></defs>
<rect width="1080" height="1350" fill="url(#bg)"/><circle cx="1015" cy="80" r="330" fill="${p.orb1}" opacity=".12"/><circle cx="-90" cy="1190" r="340" fill="${p.orb2}" opacity=".14"/>
<g font-family="${p.headFont}" fill="${p.ink}"><text x="84" y="144" font-size="29" letter-spacing="8" fill="${p.muted}" font-family="Arial, sans-serif">YOUR YEAR IN STORIES</text><text x="80" y="294" font-size="136" font-weight="bold">${esc(y)}</text><path d="M80 335 H1000" stroke="${p.divider}" stroke-width="2"/>
<text x="90" y="460" font-size="31" fill="${p.muted}" font-family="Arial, sans-serif">BOOKS COMPLETED</text><text x="90" y="584" font-size="116" font-weight="bold" fill="${p.booksAccent}">${books}</text>
<text x="580" y="460" font-size="31" fill="${p.muted}" font-family="Arial, sans-serif">GAMES COMPLETED</text><text x="580" y="584" font-size="116" font-weight="bold" fill="${p.gamesAccent}">${games}</text>
<rect x="80" y="660" width="920" height="258" rx="34" fill="${p.cardFill}" stroke="${p.cardStroke}" stroke-width="2"/><text x="125" y="748" font-size="32" fill="${p.muted}" font-family="Arial, sans-serif">TOTAL TRACKED TIME</text><text x="120" y="866" font-size="98" font-weight="bold">${Math.round((reading + gaming) / 60)}<tspan font-size="43"> hours</tspan></text>
<text x="90" y="1022" font-size="33" fill="${p.muted}" font-family="Arial, sans-serif">Reading time</text><text x="990" y="1022" font-size="38" font-weight="bold" text-anchor="end">${Math.round(reading)} min</text>
<text x="90" y="1106" font-size="33" fill="${p.muted}" font-family="Arial, sans-serif">Gaming time</text><text x="990" y="1106" font-size="38" font-weight="bold" text-anchor="end">${Math.round(gaming)} min</text>
<text x="90" y="1192" font-size="33" fill="${p.muted}" font-family="Arial, sans-serif">Pages in timed sessions</text><text x="990" y="1192" font-size="38" font-weight="bold" text-anchor="end">${pages}</text>
<text x="90" y="1295" font-size="24" fill="${p.footer}" font-family="Arial, sans-serif">Recorded activity only · Undated imports not estimated</text></g></svg>`;
}

export async function downloadRewindCard(rewind, theme = 'night') {
  const svg = buildRewindSvg(rewind, theme);
  const svgUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = svgUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1350;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas unavailable on this device.');
    context.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Unable to export rewind image.');
    return await saveCalendarPng(blob, `diary-rewind-${rewind.year}.png`, 'downloads');
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}
