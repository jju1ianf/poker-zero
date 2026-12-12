import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const publicDir = path.join(repoRoot, 'packages', 'web', 'public');
fs.mkdirSync(publicDir, { recursive: true });

// Full-bleed iOS icon (Apple automatically masks corners to a superellipse)
const iconHtml = `<!DOCTYPE html>
<html>
<head><style>html,body{margin:0;padding:0;width:512px;height:512px;overflow:hidden;}</style></head>
<body>
<svg width="512" height="512" viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#1e6b4f" />
      <stop offset="55%" stop-color="#114633" />
      <stop offset="100%" stop-color="#0b2c21" />
    </linearGradient>
    <linearGradient id="goldGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#ffe18c" />
      <stop offset="50%" stop-color="#ebb244" />
      <stop offset="100%" stop-color="#b87c19" />
    </linearGradient>
    <linearGradient id="cardGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffffff" />
      <stop offset="100%" stop-color="#efe8d8" />
    </linearGradient>
    <filter id="cardShadow" x="-20%" y="-20%" width="140%" height="145%">
      <feDropShadow dx="0" dy="18" stdDeviation="18" flood-color="#04150f" flood-opacity="0.55" />
    </filter>
  </defs>
  <rect x="0" y="0" width="1024" height="1024" fill="url(#bgGrad)" />
  <rect x="44" y="44" width="936" height="936" rx="180" fill="none" stroke="url(#goldGrad)" stroke-opacity="0.45" stroke-width="12" />
  <circle cx="512" cy="512" r="340" fill="none" stroke="#ffffff" stroke-opacity="0.08" stroke-width="28" stroke-dasharray="52 36" />
  <g transform="translate(415 510) rotate(-14)" filter="url(#cardShadow)">
    <rect x="-165" y="-235" width="330" height="470" rx="36" fill="url(#cardGrad)" stroke="#d6ccb6" stroke-width="6" />
    <text x="-126" y="-145" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="84" font-weight="800" fill="#c62828">A</text>
    <path d="M-90 -106 C-90 -116 -102 -124 -111 -115 C-120 -124 -132 -116 -132 -106 C-132 -92 -111 -77 -111 -77 C-111 -77 -90 -92 -90 -106 Z" fill="#c62828" transform="translate(18, 6)" />
  </g>
  <g transform="translate(570 520) rotate(9)" filter="url(#cardShadow)">
    <rect x="-175" y="-250" width="350" height="500" rx="38" fill="url(#cardGrad)" stroke="url(#goldGrad)" stroke-width="9" />
    <text x="-136" y="-154" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="90" font-weight="800" fill="#172026">A</text>
    <g transform="translate(0, 14)">
      <path d="M0 -130 C-40 -68 -114 -19 -114 40 C-114 80 -84 106 -50 106 C-31 106 -17 97 -8 85 C-10 112 -21 132 -44 146 L44 146 C21 132 10 112 8 85 C17 97 31 106 50 106 C84 106 114 80 114 40 C114 -19 40 -68 0 -130 Z" fill="#172026" />
      <path d="M0 -26 L22 10 L0 46 L-22 10 Z" fill="url(#goldGrad)" />
    </g>
  </g>
  <g transform="translate(285 735)" filter="url(#cardShadow)">
    <circle cx="0" cy="0" r="104" fill="#c8372d" stroke="#fff9ec" stroke-width="11" />
    <circle cx="0" cy="0" r="88" fill="none" stroke="#fff9ec" stroke-width="17" stroke-dasharray="28 28" />
    <circle cx="0" cy="0" r="58" fill="#16212a" stroke="url(#goldGrad)" stroke-width="7" />
    <text x="0" y="20" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="60" font-weight="800" fill="url(#goldGrad)">♠</text>
  </g>
</svg>
</body>
</html>`;

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pz-pwa-icons-'));
const png512 = path.join(publicDir, 'icon-512.png');
const chromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({
  headless: true,
  executablePath: fs.existsSync(chromePath) ? chromePath : undefined,
});
try {
  const page = await browser.newPage({ viewport: { width: 512, height: 512 } });
  await page.setContent(iconHtml);
  await page.screenshot({ path: png512 });
} finally {
  await browser.close();
}

execFileSync('sips', ['-z', '192', '192', png512, '--out', path.join(publicDir, 'icon-192.png')], { stdio: 'ignore' });
execFileSync('sips', ['-z', '180', '180', png512, '--out', path.join(publicDir, 'apple-touch-icon.png')], { stdio: 'ignore' });
fs.rmSync(tmpDir, { recursive: true, force: true });
console.log('✓ Generated PWA icons in packages/web/public/');
