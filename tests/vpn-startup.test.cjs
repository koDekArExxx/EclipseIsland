const { test } = require('node:test');
const assert = require('node:assert/strict');
const { sanitize } = require('../electron/settings.cjs');
const { findPinnedVpn, startVpnAtLogin } = require('../electron/vpn-startup.cjs');

test('VPN autostart is opt-in and accepts only the supported clients', () => {
  assert.equal(sanitize({ autoLaunch: true }).startupVpn, 'off');
  assert.equal(sanitize({ startupVpn: 'https://other.invalid' }).startupVpn, 'off');
  assert.equal(sanitize({ startupVpn: 'incy' }).startupVpn, 'incy');
  assert.equal(sanitize({ startupVpn: 'happ' }).startupVpn, 'happ');
});

test('INCY uses its idempotent connect URL and handles missing protocol registrations', async () => {
  const opened = [];
  const shell = { openExternal: async url => opened.push(url) };
  const app = { getApplicationNameForProtocol: () => 'INCY' };
  assert.deepEqual(await startVpnAtLogin('incy', { app, shell }), { client: 'incy' });
  app.getApplicationNameForProtocol = () => '';
  assert.match((await startVpnAtLogin('incy', { app, shell })).error, /Установите INCY/);
  assert.deepEqual(opened, ['incy://connect']);
});

const happExecutable = 'C:\\Program Files\\FlyFrogLLC\\Happ\\Happ.exe';

test('Happ receives its connect command through the registered protocol handler', async () => {
  const opened = [];
  const shell = { openExternal: async url => opened.push(url) };
  const app = { getApplicationInfoForProtocol: async url => {
    assert.equal(url, 'happ://connect');
    return { path: happExecutable };
  } };
  assert.deepEqual(await startVpnAtLogin('happ', { app, shell }), { client: 'happ' });
  assert.deepEqual(opened, ['happ://connect']);
});

test('Happ receives the connect argument even without a registered protocol handler', async () => {
  const opened = [];
  const app = { getApplicationInfoForProtocol: async () => { throw Error('Not registered'); } };
  const env = { ProgramFiles: 'C:\\Program Files' };
  const fileStat = async name => ({ isFile: () => name === happExecutable });
  const runHapp = async (name, url) => { opened.push([name, url]); };
  assert.deepEqual(await startVpnAtLogin('happ', { app, env, fileStat, runHapp }), { client: 'happ' });
  assert.match((await startVpnAtLogin('happ', { app, env: {}, fileStat, runHapp })).error, /Happ не найден/);
  assert.deepEqual(opened, [[happExecutable, 'happ://connect']]);
});

test('pinned VPNs match the EXE or resolved shortcut target for the selected client', async () => {
  const shortcut = 'C:\\Users\\User\\Desktop\\VPN.lnk';
  const incyExecutable = 'C:\\Apps\\INCY\\Incy.Desktop.exe';
  const app = { getApplicationInfoForProtocol: async url => ({
    path: url === 'happ://connect' ? happExecutable : incyExecutable.toLowerCase(),
  }) };
  const shell = { readShortcutLink: name => {
    assert.equal(name, shortcut);
    return { target: happExecutable };
  } };
  assert.equal(await findPinnedVpn('happ', shortcut, { app, shell }), happExecutable);
  assert.equal(await findPinnedVpn('happ', happExecutable, { app, shell }), happExecutable);
  assert.equal(await findPinnedVpn('incy', shortcut, { app, shell }), null);
  assert.equal(await findPinnedVpn('incy', incyExecutable, { app, shell }), incyExecutable);
  assert.equal(await findPinnedVpn('happ', 'C:\\Apps\\Editor.exe', { app, shell }), null);
  shell.readShortcutLink = () => { throw Error('Broken shortcut'); };
  assert.equal(await findPinnedVpn('happ', shortcut, { app, shell }), null);
});

test('a pinned Happ outside the standard install folders gets the connect command', async () => {
  const pinnedExecutable = 'D:\\VPN\\Happ.exe';
  const launched = [];
  const app = { getApplicationInfoForProtocol: async () => { throw Error('Not registered'); } };
  const fileStat = async name => ({ isFile: () => name === pinnedExecutable });
  const runHapp = async (name, url) => { launched.push([name, url]); };
  assert.deepEqual(await startVpnAtLogin('happ', { app, pinnedExecutable, env: {}, fileStat, runHapp }), { client: 'happ' });
  assert.deepEqual(launched, [[pinnedExecutable, 'happ://connect']]);
});
