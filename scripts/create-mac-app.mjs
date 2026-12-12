import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const desktopAppPath = path.join(os.homedir(), 'Desktop', 'Poker Zero.app');
const contentsDir = path.join(desktopAppPath, 'Contents');
const macosDir = path.join(contentsDir, 'MacOS');
const resourcesDir = path.join(contentsDir, 'Resources');

// 1. Render a crisp 1024x1024 macOS squircle poker icon via headless Chrome
const iconHtml = `<!DOCTYPE html>
<html>
<head>
<style>
  html, body {
    margin: 0;
    padding: 0;
    width: 1024px;
    height: 1024px;
    background: transparent;
    display: grid;
    place-items: center;
  }
</style>
</head>
<body>
<svg width="1024" height="1024" viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <!-- macOS Big Sur / Sequoia icon padding (100px margin around 824x824 squircle) -->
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
    <filter id="dropShadow" x="-15%" y="-15%" width="130%" height="135%">
      <feDropShadow dx="0" dy="22" stdDeviation="24" flood-color="#000000" flood-opacity="0.48" />
    </filter>
    <filter id="cardShadow" x="-20%" y="-20%" width="140%" height="145%">
      <feDropShadow dx="0" dy="18" stdDeviation="18" flood-color="#04150f" flood-opacity="0.55" />
    </filter>
  </defs>

  <!-- Outer rounded squircle -->
  <rect x="92" y="92" width="840" height="840" rx="188" fill="url(#bgGrad)" filter="url(#dropShadow)" />
  <!-- Subtle gold inner rail -->
  <rect x="116" y="116" width="792" height="792" rx="166" fill="none" stroke="url(#goldGrad)" stroke-opacity="0.45" stroke-width="10" />
  <!-- Subtle poker chip dashed ring in background -->
  <circle cx="512" cy="512" r="305" fill="none" stroke="#ffffff" stroke-opacity="0.08" stroke-width="26" stroke-dasharray="48 34" />

  <!-- Back card (subtle Ace of Hearts tilted left) -->
  <g transform="translate(425 510) rotate(-14)" filter="url(#cardShadow)">
    <rect x="-155" y="-220" width="310" height="440" rx="34" fill="url(#cardGrad)" stroke="#d6ccb6" stroke-width="6" />
    <text x="-118" y="-138" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="78" font-weight="800" fill="#c62828">A</text>
    <path d="M-90 -106 C-90 -116 -102 -124 -111 -115 C-120 -124 -132 -116 -132 -106 C-132 -92 -111 -77 -111 -77 C-111 -77 -90 -92 -90 -106 Z" fill="#c62828" transform="translate(22, 6)" />
  </g>

  <!-- Front card (Ace of Spades tilted right) -->
  <g transform="translate(565 520) rotate(9)" filter="url(#cardShadow)">
    <rect x="-165" y="-235" width="330" height="470" rx="36" fill="url(#cardGrad)" stroke="url(#goldGrad)" stroke-width="8" />
    <!-- Top-left A + mini spade -->
    <text x="-128" y="-146" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="84" font-weight="800" fill="#172026">A</text>
    <!-- Center bold spade -->
    <g transform="translate(0, 12)">
      <path d="M0 -122 C-38 -65 -108 -18 -108 38 C-108 75 -80 100 -48 100 C-30 100 -16 92 -8 80 C-10 105 -20 124 -42 138 L42 138 C20 124 10 105 8 80 C16 92 30 100 48 100 C80 100 108 75 108 38 C108 -18 38 -65 0 -122 Z" fill="#172026" />
      <!-- Gold diamond highlight inside spade -->
      <path d="M0 -24 L20 10 L0 44 L-20 10 Z" fill="url(#goldGrad)" />
    </g>
  </g>

  <!-- Small gold poker chip badge bottom-left -->
  <g transform="translate(305 715)" filter="url(#cardShadow)">
    <circle cx="0" cy="0" r="96" fill="#c8372d" stroke="#fff9ec" stroke-width="10" />
    <circle cx="0" cy="0" r="82" fill="none" stroke="#fff9ec" stroke-width="16" stroke-dasharray="26 26" />
    <circle cx="0" cy="0" r="54" fill="#16212a" stroke="url(#goldGrad)" stroke-width="6" />
    <text x="0" y="18" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="56" font-weight="800" fill="url(#goldGrad)">♠</text>
  </g>
</svg>
</body>
</html>`;

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'poker-zero-icon-'));
const png1024 = path.join(tmpDir, 'icon-1024.png');
const iconsetDir = path.join(tmpDir, 'AppIcon.iconset');
fs.mkdirSync(iconsetDir, { recursive: true });

const chromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({
  headless: true,
  executablePath: fs.existsSync(chromePath) ? chromePath : undefined,
});
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
  await page.setContent(iconHtml);
  await page.screenshot({ path: png1024, omitBackground: true });
} finally {
  await browser.close();
}

// 2. Build multi-resolution macOS .icns using sips + iconutil
const sizes = [
  [16, 'icon_16x16.png'],
  [32, 'icon_16x16@2x.png'],
  [32, 'icon_32x32.png'],
  [64, 'icon_32x32@2x.png'],
  [128, 'icon_128x128.png'],
  [256, 'icon_128x128@2x.png'],
  [256, 'icon_256x256.png'],
  [512, 'icon_256x256@2x.png'],
  [512, 'icon_512x512.png'],
  [1024, 'icon_512x512@2x.png'],
];

for (const [px, filename] of sizes) {
  execFileSync('sips', ['-z', String(px), String(px), png1024, '--out', path.join(iconsetDir, filename)], {
    stdio: 'ignore',
  });
}

// 3. Create ~/Desktop/Poker Zero.app bundle
fs.rmSync(desktopAppPath, { recursive: true, force: true });
fs.mkdirSync(macosDir, { recursive: true });
fs.mkdirSync(resourcesDir, { recursive: true });

const icnsOut = path.join(resourcesDir, 'AppIcon.icns');
execFileSync('iconutil', ['-c', 'icns', iconsetDir, '-o', icnsOut]);

// Also save preview PNG into tmp cleanup check
const infoPlist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>en</string>
  <key>CFBundleDisplayName</key>
  <string>Poker Zero</string>
  <key>CFBundleExecutable</key>
  <string>poker-zero-launcher</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>CFBundleIdentifier</key>
  <string>local.pokerzero.app</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>Poker Zero</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>1.0.0</string>
  <key>CFBundleVersion</key>
  <string>1</string>
  <key>LSMinimumSystemVersion</key>
  <string>12.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
</dict>
</plist>
`;
fs.writeFileSync(path.join(contentsDir, 'Info.plist'), infoPlist);

const nodeBin = process.execPath;
const launcherScript = `#!/bin/bash
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
REPO_DIR="${repoRoot}"
PORT=3847
URL="http://127.0.0.1:\${PORT}"
LOG_FILE="\${REPO_DIR}/data/server.log"

mkdir -p "\${REPO_DIR}/data"

# Start local Node server if not already healthy
if ! /usr/bin/curl -sf "\${URL}/api/health" >/dev/null 2>&1; then
  cd "\${REPO_DIR}" || exit 1
  nohup "${nodeBin}" "\${REPO_DIR}/packages/server/dist/index.js" >>"\${LOG_FILE}" 2>&1 </dev/null &
  # Wait up to 6 seconds for server startup
  for _ in $(seq 1 30); do
    if /usr/bin/curl -sf "\${URL}/api/health" >/dev/null 2>&1; then
      break
    fi
    sleep 0.2
  done
fi

# Open as a clean standalone desktop app window in Chrome if available, else default browser
if [ -d "/Applications/Google Chrome.app" ]; then
  /usr/bin/open -na "/Applications/Google Chrome.app" --args --app="\${URL}" --window-size=1366,860
else
  /usr/bin/open "\${URL}"
fi
`;

const launcherPath = path.join(macosDir, 'poker-zero-launcher');
fs.writeFileSync(launcherPath, launcherScript, { mode: 0o755 });

// Refresh Finder / LaunchServices icon registration
try {
  execFileSync('/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister', [
    '-f',
    desktopAppPath,
  ]);
} catch {
  // Non-fatal
}
execFileSync('touch', [desktopAppPath]);

// Copy a small preview to inspect right now
const previewPath = path.join(repoRoot, 'data', 'app-icon-preview.png');
fs.mkdirSync(path.dirname(previewPath), { recursive: true });
fs.copyFileSync(png1024, previewPath);
fs.rmSync(tmpDir, { recursive: true, force: true });

console.log('✓ Created macOS desktop app:', desktopAppPath);
console.log('✓ Icon preview saved at:', previewPath);
