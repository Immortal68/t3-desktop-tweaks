import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { readPacked, sha256, withAsar } from './asar.mjs';

const bootPath = 'apps/desktop/dist-electron/boot.cjs';
const mainPath = 'apps/desktop/dist-electron/main.cjs';
const bootHash = '7264a39eb496414ba9ad8d25adde7b772d7abaed25d3e5b331ebdd8792d38128';
const mainHash = 'f38432c46b1a08f36d3f9a1002f5a777dadc88c89c018585181679ea0229b1a7';
const fuseSentinel = 'dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX';

export function desktopPaths(target) {
  const resources = dirname(target);
  if (basename(target).toLowerCase() !== 'server.asar' || basename(resources).toLowerCase() !== 'resources') return null;
  const app = join(resources, 'app.asar');
  const executable = join(dirname(resources), 'T3 Code (Beta).exe');
  return existsSync(app) || existsSync(executable) ? { app, executable } : null;
}

export function inspectDesktop({ app, executable }) {
  const desktop = withAsar(app, (archive) => {
    const pkg = JSON.parse(readPacked(archive, 'package.json'));
    const boot = sha256(readPacked(archive, bootPath));
    const main = sha256(readPacked(archive, mainPath));
    return { version: pkg.version, commit: pkg.t3codeCommitHash, appHeaderSHA256: archive.headerHash,
      bootSHA256: boot, mainSHA256: main, reviewedLaunchCode: boot === bootHash && main === mainHash };
  });
  const exe = readFileSync(executable);
  const sentinel = exe.indexOf(fuseSentinel);
  const start = sentinel + fuseSentinel.length;
  if (sentinel < 0 || exe.indexOf(fuseSentinel, start) >= 0 || exe[start] !== 1 || exe[start + 1] < 6) throw new Error('Unknown Electron fuse wire');
  const wire = exe.toString('ascii', start + 2, start + 2 + exe[start + 1]);
  if (!/^[0-3]+$/.test(wire)) throw new Error('Malformed Electron fuse wire');
  const key = Buffer.from('[{"file":"resources\\\\app.asar"');
  const resourceAt = exe.indexOf(key);
  const resourceEnd = exe.indexOf(']', resourceAt + key.length);
  if (resourceAt < 0 || resourceEnd < 0 || resourceEnd - resourceAt > 4096) throw new Error('Unrecognized Electron ASAR integrity resource');
  const embedded = JSON.parse(exe.toString('utf8', resourceAt, resourceEnd + 1));
  const known = (name) => embedded.find((x) => x.file === `resources\\${name}` && x.alg === 'SHA256' && /^[0-9a-f]{64}$/.test(x.value))?.value;
  return { ...desktop, fuseWire: wire, embeddedAsarIntegrityValidation: wire[4] === '1', onlyLoadAppFromAsar: wire[5] === '1',
    integrityFuseKnownDisabled: wire[4] === '0', embeddedAppHeaderSHA256: known('app.asar'), embeddedServerHeaderSHA256: known('server.asar') };
}

export function assertDesktopClosed(paths) {
  if (!paths || process.platform !== 'win32') return;
  const shell = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const result = spawnSync(shell, ['-NoProfile', '-NonInteractive', '-Command', '$ErrorActionPreference="Stop"; @(Get-Process | Where-Object ProcessName -eq "T3 Code (Beta)").Count'], { encoding: 'utf8', windowsHide: true, timeout: 15_000 });
  const count = result.stdout?.trim();
  if (result.error || result.status !== 0 || !/^\d+$/.test(count ?? '')) throw new Error('Cannot verify T3 Code has exited; no replacement attempted');
  if (Number(count) !== 0) throw Object.assign(new Error('T3 Code (Beta) is running. Close it normally or use the corresponding after-close PowerShell helper.'), { code: 'T3_RUNNING' });
}
