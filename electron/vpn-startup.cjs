const { spawn } = require('node:child_process');
const { stat } = require('node:fs/promises');
const { win32: path } = require('node:path');

const connectUrls = { happ: 'happ://connect', incy: 'incy://connect' };

function isSameExecutable(left, right) {
  return typeof left === 'string' && typeof right === 'string'
    && path.normalize(left).toLowerCase() === path.normalize(right).toLowerCase();
}

function isHappPath(value) {
  return typeof value === 'string' && path.isAbsolute(value) && path.basename(value).toLowerCase() === 'happ.exe';
}

async function findPinnedVpn(client, target, { app, shell }) {
  let executable = target;
  if (path.extname(target).toLowerCase() === '.lnk') {
    try { executable = shell.readShortcutLink(target).target; }
    catch { return null; }
  }
  if (!executable || !path.isAbsolute(executable) || path.extname(executable).toLowerCase() !== '.exe') return null;
  if (path.basename(executable).toLowerCase() === `${client}.exe`) return executable;

  const association = await app.getApplicationInfoForProtocol(connectUrls[client]).catch(() => null);
  return isSameExecutable(association?.path, executable) ? executable : null;
}

async function findHapp(registeredPath, pinnedExecutable, env, fileStat) {
  const roots = [env.ProgramW6432, env.ProgramFiles, env['ProgramFiles(x86)'],
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs')].filter(root => root && path.isAbsolute(root));
  const installed = roots.flatMap(root => [path.join(root, 'FlyFrogLLC', 'Happ', 'Happ.exe'), path.join(root, 'Happ', 'Happ.exe')]);
  const candidates = new Set([pinnedExecutable, ...installed, registeredPath].filter(isHappPath));
  for (const executable of candidates) {
    const entry = await fileStat(executable).catch(() => null);
    if (entry?.isFile()) return executable;
  }
  return null;
}

function launchHapp(executable, url) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, [url], { cwd: path.dirname(executable), detached: true, stdio: 'ignore' });
    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}

async function startVpnAtLogin(client, { app, shell, pinnedExecutable, env = process.env, fileStat = stat, runHapp = launchHapp }) {
  try {
    const url = connectUrls[client];
    if (client === 'incy') {
      if (!app.getApplicationNameForProtocol(url)) {
        return { client, error: 'Установите INCY с поддержкой ссылок incy://.' };
      }
      await shell.openExternal(url);
      return { client };
    }
    if (client === 'happ') {
      const association = await app.getApplicationInfoForProtocol(url).catch(() => null);
      if (isHappPath(association?.path) || isSameExecutable(association?.path, pinnedExecutable)) {
        try {
          await shell.openExternal(url);
          return { client };
        } catch { /* Try delivering the same command directly to Happ.exe. */ }
      }
      const executable = await findHapp(association?.path, pinnedExecutable, env, fileStat);
      if (!executable) return { client, error: 'Happ не найден. Установите настольную версию Happ.' };
      await runHapp(executable, url);
      return { client };
    }
  } catch {
    return { client, error: client === 'happ' ? 'Не удалось передать команду подключения в Happ.' : 'Не удалось открыть INCY.' };
  }
  return null;
}
module.exports = { findPinnedVpn, startVpnAtLogin };
