SHIFA DREAM WORLD — PREMIUM MOBILE BUILD

PROJECT FILES
- index.html: App structure
- css/style.css: Responsive styling and theme palettes
- js/app.js: App features and local storage logic
- manifest.webmanifest + icon.svg: Installable app metadata
- service-worker.js: Local app-shell caching for supported browsers

RUN
1. Extract the ZIP.
2. Open the folder in VS Code.
3. Run index.html using a local development server (for example, VS Code Live Server).
4. For PWA install/offline caching, deploy on HTTPS or localhost. Opening index.html directly with file:// will not enable service workers.

NEW IN THIS BUILD
- Full Liquid Glass visual system: translucent cards, glass header/navigation, frosted sheets, reflective controls and soft ambient gradients
- Lavender, Midnight and Peach theme options
- Daily Mood Garden with recent mood history
- Backup export and restore for app data
- Ambient sound volume control
- PWA manifest, SVG + 192/512 PNG icons, Apple touch icon and versioned service worker
- Install prompt where the browser supports it

IMPORTANT
- Diary and other app data remain in browser local storage and are NOT encrypted.
- The passcode is only a casual screen lock, not real authentication.
- Backup JSON may contain private diary entries and uploaded photos. Store it securely.
- This build passed JavaScript syntax checking, HTML parsing and ZIP integrity checking. It has not yet been tested on a physical phone or across all browsers.


KNOWN LIMITATIONS / NEXT IMPROVEMENTS
- Data is stored only in this browser/device; there is no cloud sync or multi-device account.
- Diary, photos and backup JSON are not encrypted. Do not store highly sensitive information.
- The passcode is a casual screen lock, not secure authentication.
- Tailwind, Google Fonts and Font Awesome load from CDNs; first-time styling/icons may be limited offline.
- Background ambience is synthesized by Web Audio, not a full music library/player.
- Install prompts vary by browser; iOS may require Share > Add to Home Screen.
- Test on real Android/iOS devices for safe-area, touch, performance and PWA behavior before public release.
- A modular JavaScript refactor, stronger backup validation, cloud sync and automated accessibility tests would be good next steps.
