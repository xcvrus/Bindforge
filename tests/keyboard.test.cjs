const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const engine = vm.createContext({});
for (const file of ['keyboard.js', 'transfer.js']) {
  vm.runInContext(fs.readFileSync(require.resolve('../' + file), 'utf8'), engine);
}

for (const [browser, short, long] of [
  ['PageUp', 'PGUP', 'PAGEUP'],
  ['PageDown', 'PGDN', 'PAGEDOWN']
]) {
  test('T13: ' + browser + ' capture, map aliases and export', () => {
    const captured = engine.capturedKeyCode(browser);
    const mapKey = vm.runInContext('KEY_ROWS.flat()', engine).find(key => key.id === short);
    assert.equal(captured, long);
    assert.equal(engine.normalizeKeyCode(mapKey.id), captured);
    for (const spelling of [short, short.toLowerCase(), long]) {
      const source = '"KeyBindings" { "Keys" { "AbilityPrimary1" { "Key" "' + spelling + '" } } }';
      const input = engine.readBindings(source);
      assert.equal(engine.normalizeKeyCode(input.abilities[0].children[0].value), captured);
      const copied = engine.readBindings(engine.buildResult(input, [], ['axe']));
      assert.equal(copied.templates.get('axe')[0].children[0].value, spelling);

      const selection = [{
        targets: new Set(['axe']),
        entries: [{name:'AbilityPrimary1QuickCast', raw:'"AbilityPrimary1QuickCast" { "Key" "' + captured + '" "Modifier" "ALT" }'}]
      }];
      const edited = engine.readBindings(engine.buildResult(input, selection, ['axe']));
      engine.verifyResult(input, selection, ['axe'], edited);
      assert.equal(edited.templates.get('axe')[0].children[0].value, long);
    }
  });
}

test('T13: capture keeps physical keys, arrows and punctuation', () => {
  for (const [browser, expected] of [['KeyQ','Q'], ['Digit1','1'], ['ArrowLeft','LEFTARROW'], ['Backslash','\\']]) {
    assert.equal(engine.capturedKeyCode(browser), expected);
  }
});
