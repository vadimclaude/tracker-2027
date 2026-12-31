// Copies the web tracker into www/ for the iPhone app. The files in the repository root stay the source.
import { cpSync, mkdirSync, rmSync } from 'node:fs';

const files = ['index.html', 'app.js', 'cloud.js', 'style.css', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
rmSync('www', { recursive: true, force: true });
mkdirSync('www');
for (const f of files) cpSync(f, `www/${f}`);
console.log(`www/ ready: ${files.length} files`);
