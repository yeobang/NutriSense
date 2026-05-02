// Replace the v2 ngrok binary bundled inside @expo/ngrok-bin with the system v3 ngrok.
// Background: ngrok deprecated the v2 protocol on the server side in 2024-08, but @expo/ngrok-bin
// on npm still ships v2.3.41. Combined with the JS patch in patches/, this restores `expo start --tunnel`.

import { existsSync, copyFileSync, renameSync, mkdirSync, writeFileSync, statSync, chmodSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir, platform, arch } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

function targetBinaryPath() {
  const plat = platform();
  const a = arch();
  const dir = join(root, 'node_modules', '@expo', `ngrok-bin-${plat}-${a}`);
  const exe = plat === 'win32' ? 'ngrok.exe' : 'ngrok';
  return { dir, file: join(dir, exe) };
}

function readVersion(binPath) {
  try {
    const out = execFileSync(binPath, ['version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const m = out.match(/ngrok version\s+(\d+)\.(\d+)\.(\d+)/);
    if (!m) return null;
    return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), raw: out.trim() };
  } catch {
    return null;
  }
}

function which(cmd) {
  const sysCmd = platform() === 'win32' ? 'where' : 'which';
  const r = spawnSync(sysCmd, [cmd], { encoding: 'utf8' });
  if (r.status !== 0) return null;
  // Filter out npm-local wrappers (node_modules/.bin/ngrok) — those are JS shims, not the real exe.
  const candidates = r.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  for (const c of candidates) {
    if (c.includes('node_modules')) continue;
    if (platform() === 'win32' && !/\.exe$/i.test(c)) continue;
    return c;
  }
  return null;
}

function findSystemNgrok() {
  const fromPath = which('ngrok');
  if (fromPath && existsSync(fromPath)) return fromPath;

  if (platform() === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || '';
    const candidates = [
      join(localAppData, 'Microsoft', 'WinGet', 'Packages', 'Ngrok.Ngrok_Microsoft.Winget.Source_8wekyb3d8bbwe', 'ngrok.exe'),
      join(process.env.ProgramFiles || 'C:/Program Files', 'ngrok', 'ngrok.exe'),
    ];
    for (const c of candidates) if (existsSync(c)) return c;
  }
  return null;
}

const { dir, file } = targetBinaryPath();
if (!existsSync(dir)) {
  console.log(`[replace-ngrok-bin] target dir not present (${dir}); skipping. (Run after npm install.)`);
  process.exit(0);
}

const current = readVersion(file);
if (current && current.major >= 3) {
  console.log(`[replace-ngrok-bin] already v${current.major}.${current.minor}.${current.patch}; skipping.`);
  process.exit(0);
}

const sys = findSystemNgrok();
if (!sys) {
  console.warn(
    '[replace-ngrok-bin] system ngrok v3 not found.\n' +
      '  Install ngrok v3 (https://ngrok.com/download) so this script can copy it in,\n' +
      '  or `expo start --tunnel` will keep failing with "remote gone away".'
  );
  process.exit(0);
}

const sysVer = readVersion(sys);
if (!sysVer || sysVer.major < 3) {
  console.warn(`[replace-ngrok-bin] system ngrok at ${sys} is v${sysVer?.major ?? '?'}; need v3+. Skipping.`);
  process.exit(0);
}

const backup = file + '.v2.bak';
if (existsSync(file) && !existsSync(backup)) {
  renameSync(file, backup);
}
copyFileSync(sys, file);
if (platform() !== 'win32') chmodSync(file, 0o755);
console.log(`[replace-ngrok-bin] swapped ${file} → v${sysVer.major}.${sysVer.minor}.${sysVer.patch} (from ${sys})`);
