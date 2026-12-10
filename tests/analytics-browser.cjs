// Run with Node 24 and a Chromium executable passed as the first argument.
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {mkdtempDisposableSync, readFileSync, writeFileSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join, resolve} = require('node:path');
const {setTimeout: delay} = require('node:timers/promises');
const {pathToFileURL} = require('node:url');

async function until(get, description) {
  for (let attempt = 0; attempt < 120; attempt++) {
    const result = await get();
    if (result) return result;
    await delay(50);
  }
  throw new Error(`Timed out: ${description}`);
}

async function connect(endpoint) {
  const socket = new WebSocket(endpoint);
  await Promise.race([
    once(socket, 'open'),
    once(socket, 'error').then(([error]) => { throw error; })
  ]);
  let nextId = 0;
  const pending = new Map();
  const events = [];
  socket.addEventListener('message', ({data}) => {
    const message = JSON.parse(data);
    if (!message.id) {
      events.push(message);
      return;
    }
    const {resolve, reject, timer} = pending.get(message.id);
    clearTimeout(timer);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => reject(new Error(`Timed out: ${method}`)), 6000);
    pending.set(id, {resolve, reject, timer});
    socket.send(JSON.stringify({id, method, params}));
  });
  return {send, events, close: () => socket.close()};
}

async function testPage(cdp, tmp) {
  const {send, events} = cdp;
  async function evaluate(expression) {
    const {result, exceptionDetails} = await send('Runtime.evaluate', {
      expression, returnByValue: true, awaitPromise: true, userGesture: true
    });
    assert.equal(exceptionDetails, undefined, result.description);
    return result.value;
  }

  await send('Page.enable');
  await send('Network.enable');
  await send('Runtime.enable');
  const url = pathToFileURL(resolve(__dirname, '../analytics.html')).href;
  await send('Page.navigate', {url});
  await until(() => evaluate("location.href.endsWith('/analytics.html') && document.readyState === 'complete'"), 'page load');
  assert.equal(await evaluate("document.querySelector('#session').hidden"), true);
  assert.equal(await evaluate("typeof RecorderAnalytics"), 'object');
  await send('Page.setInterceptFileChooserDialog', {enabled: true});
  events.length = 0;

  async function choose(files) {
    const previous = events.length;
    await evaluate("document.querySelector('#open-file').click()");
    const opened = await until(() => events.slice(previous).find(event =>
      event.method === 'Page.fileChooserOpened'), 'file chooser');
    await send('DOM.setFileInputFiles', {files, backendNodeId: opened.params.backendNodeId});
  }
  const cell = id => evaluate(`document.getElementById(${JSON.stringify(id)}).textContent`);
  const current = resolve(__dirname, 'fixtures/analytics/session-v2.json');
  const legacy = resolve(__dirname, 'fixtures/analytics/session-v1.json');
  const originals = [current, legacy].map(file => readFileSync(file));

  for (const [file, name] of [[current, 'session-v2.json'], [legacy, 'session-v1.json']]) {
    await choose([file]);
    await until(async () => await cell('session-name') === name, 'session loaded');
    assert.equal(await cell('active-time'), '0,440 с');
    assert.equal(await cell('total-downs'), '2');
    assert.equal(await cell('rate'), '272,7');
    assert.equal(await cell('gaps'), '3');
    assert.equal(await cell('gap-time'), '0,060 с суммарно');
    assert.match(await cell('quality'), /Запись неполная.*не подтверждена/);
    assert.equal(await cell('chords-rows'), 'Левый Alt + Q1');
  }

  await choose([]);
  assert.equal(await cell('session-name'), 'session-v1.json');
  const invalid = join(tmp, 'broken.json');
  writeFileSync(invalid, '{"schemaVersion":2,');
  await choose([invalid]);
  await until(() => cell('import-error'), 'invalid import error');
  assert.match(await cell('import-error'), /некорректный файл/);
  assert.equal(await cell('session-name'), 'session-v1.json');
  assert.equal(await cell('total-downs'), '2');

  const zero = join(tmp, 'zero.json');
  const session = JSON.parse(originals[0]);
  session.keys = [];
  session.chords = [];
  session.activeMs = 0;
  session.focusGaps = [{startOffsetMs: 0, endOffsetMs: 500, reason: 'paused'}];
  session.quality.failureCode = 'NO_CONFIRMED_INPUT';
  writeFileSync(zero, JSON.stringify(session));
  await choose([zero]);
  await until(async () => await cell('session-name') === 'zero.json', 'zero session loaded');
  assert.equal(await cell('active-time'), '0 с');
  assert.equal(await cell('rate'), 'Частота недоступна');
  assert.equal(await cell('import-error'), '');
  assert.equal(await evaluate("!document.querySelector('#keys-empty').hidden && !document.querySelector('#chords-empty').hidden"), true);

  const many = join(tmp, 'many.json');
  const large = JSON.parse(originals[0]);
  large.keys = Array.from({length: 101}, (_, index) => ({
    physicalId: 'key.E1.' + index.toString(16).toUpperCase().padStart(2, '0'),
    downs: 1, completedHolds: 1, interruptedHolds: 0, totalHoldMs: 0
  }));
  large.chords = [];
  writeFileSync(many, JSON.stringify(large));
  await choose([many]);
  await until(async () => await cell('session-name') === 'many.json', 'long ranking loaded');
  assert.equal(await evaluate("document.querySelector('#keys-rows').rows.length"), 100);
  await evaluate("document.querySelector('#keys-more').click()");
  assert.equal(await evaluate("document.querySelector('#keys-rows').rows.length"), 101);
  assert.equal(await evaluate("document.querySelector('#keys-more').hidden"), true);
  assert.equal(await evaluate("document.activeElement === document.querySelector('#keys-rows').lastElementChild"), true);

  await choose([current]);
  await until(async () => await cell('session-name') === 'session-v2.json', 'previous file can be selected again');
  await send('Emulation.setDeviceMetricsOverride', {width: 320, height: 800, deviceScaleFactor: 1, mobile: false});
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.rankings')).display"), 'grid');
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);

  // Hold a read while a later file finishes to exercise the asynchronous UI state.
  await evaluate(`(() => {
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = function () {
      if (this.name === 'broken.json') {
        return new Promise(resolve => {
          window.releaseOldRead = async () => resolve(await read.call(this));
        });
      }
      return read.call(this);
    };
  })()`);
  await choose([invalid]);
  await until(() => evaluate("typeof window.releaseOldRead === 'function'"), 'first read pending');
  await choose([zero]);
  await until(async () => await cell('session-name') === 'zero.json', 'newer session loaded');
  await evaluate('window.releaseOldRead()');
  assert.equal(await cell('import-error'), '');
  assert.equal(await cell('session-name'), 'zero.json');

  const storage = await evaluate(`(async () => ({
    local: localStorage.length, session: sessionStorage.length,
    indexed: (await indexedDB.databases()).length,
    caches: typeof caches === 'undefined' ? 0 : (await caches.keys()).length
  }))()`);
  assert.deepEqual(storage, {local: 0, session: 0, indexed: 0, caches: 0});
  assert.equal(events.filter(event => event.method === 'Network.requestWillBeSent').length, 0);
  assert.equal(events.filter(event => event.method === 'Runtime.exceptionThrown').length, 0);
  for (const [index, file] of [current, legacy].entries()) assert.deepEqual(readFileSync(file), originals[index]);
}

async function main() {
  const browser = process.argv[2];
  if (!browser) throw new Error('Pass the path to Chrome, Edge or Chromium.');
  const tmp = mkdtempDisposableSync(join(tmpdir(), 'bindforge-analytics-'));
  const profile = join(tmp.path, 'profile');
  const child = spawn(browser, [
    '--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'
  ], {stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true});
  const stopped = once(child, 'close');
  stopped.catch(() => {});
  let logs = '';
  child.stderr.setEncoding('utf8').on('data', chunk => { logs = (logs + chunk).slice(-2000); });
  let cdp;
  try {
    const port = await until(() => {
      if (child.exitCode !== null) throw new Error(`Browser exited (${child.exitCode}). ${logs}`);
      try {
        return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split(/\s/)[0];
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }, 'Chromium debugging port');
    const endpoint = `http://127.0.0.1:${port}/json/list`;
    const targets = await (await fetch(endpoint, {signal: AbortSignal.timeout(6000)})).json();
    const page = targets.find(target => target.type === 'page');
    assert.ok(page, 'Chromium did not expose a page');
    cdp = await connect(page.webSocketDebuggerUrl);
    await testPage(cdp, tmp.path);
    console.log('T36: browser import, cancellation, replacement, mobile width and local-only processing passed.');
  } finally {
    cdp?.close();
    child.kill();
    try {
      await stopped;
    } finally {
      tmp.remove();
    }
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
