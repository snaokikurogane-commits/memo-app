const test = require('node:test');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const {join} = require('node:path');
const load = () => import(pathToFileURL(join(__dirname, '../v9-preview/welcome.js')).href);

class Dialog extends EventTarget {
  constructor() {
    super(); this.open = false; this.innerHTML = ''; this.fields = new Map();
    this.ownerDocument = {activeElement: {focus() {}}};
  }
  setAttribute() {}
  querySelector(selector) { return this.fields.get(selector) || {focus() {}}; }
  showModal() { this.open = true; }
  close() { this.open = false; }
  click(action) {
    const event = new Event('click');
    Object.defineProperty(event, 'target', {value: {closest: () => ({dataset: {welcomeAction: action}})}});
    this.dispatchEvent(event);
  }
}
function storage() {
  const values = new Map();
  return {getItem: key => values.get(key) || null, setItem: (key, value) => values.set(key, value), values};
}

test('skip persists only for its project and account, and an explicit open still works', async () => {
  const {bindWelcome} = await load(), local = storage();
  global.localStorage = local;
  const dialog = new Dialog(), guide = bindWelcome(dialog);
  assert.equal(guide.offer({project: 'p1', userId: 'u1'}), true);
  dialog.click('skip');
  assert.equal(dialog.open, false);
  assert.equal(guide.offer({project: 'p1', userId: 'u1'}), false);
  assert.equal(guide.offer({project: 'p1', userId: 'u2'}), true);
  guide.close();
  assert.equal(guide.offer({project: 'p2', userId: 'u1'}), true);
  guide.close();
  assert.equal(guide.open({project: 'p1', userId: 'u1'}), true);
  assert.equal(local.values.size, 1);
});

test('the three steps keep optional choices, escape nickname markup, and finish with a tailored example', async () => {
  const {bindWelcome} = await load(), local = storage(); global.localStorage = local;
  const dialog = new Dialog(), guide = bindWelcome(dialog);
  guide.open({project: 'project', userId: 'account'});
  dialog.click('next');
  dialog.fields.set('#welcome-nickname', {value: '<b>あおい</b>'});
  dialog.fields.set('input[name="welcome-purpose"]:checked', {value: 'work'});
  dialog.click('next');
  assert.match(dialog.innerHTML, /&lt;b&gt;あおい&lt;\/b&gt;/);
  assert.match(dialog.innerHTML, /来月のイベント/);
  dialog.click('back');
  assert.match(dialog.innerHTML, /value="&lt;b&gt;あおい&lt;\/b&gt;"/);
  dialog.click('next'); dialog.click('finish');
  assert.equal(dialog.open, false);
  const prefs = JSON.parse([...local.values.values()][0]);
  assert.equal(prefs.nickname, '<b>あおい</b>'); assert.equal(prefs.purpose, 'work');
  assert.equal(prefs.completed, true);
  assert.equal(guide.offer({project: 'project', userId: 'account'}), false);
});

test('Escape dismisses; unavailable storage stays usable; programmatic close does not dismiss another account', async () => {
  const {bindWelcome} = await load();
  global.localStorage = {getItem() {throw Error('unavailable');}, setItem() {throw Error('unavailable');}};
  const dialog = new Dialog(), guide = bindWelcome(dialog), scope = {project: 'p', userId: 'u'};
  assert.equal(guide.offer(scope), true);
  dialog.dispatchEvent(new Event('cancel', {cancelable: true}));
  assert.equal(dialog.open, false); assert.equal(guide.offer(scope), false);
  const other = {project: 'p', userId: 'other'};
  guide.offer(other); guide.close(); assert.equal(guide.offer(other), true);
  guide.close(); assert.equal(guide.offer({project: 'p'}), false);
});

test('malformed preferences cannot break the guide or insert markup through a saved nickname', async () => {
  const {bindWelcome} = await load(), local = storage(); global.localStorage = local;
  const scope = {project: 'p', userId: 'u'}, key = `people-notebook:welcome:v1:${JSON.stringify(['p', 'u'])}`;
  local.setItem(key, '{broken');
  const dialog = new Dialog(), guide = bindWelcome(dialog);
  assert.equal(guide.offer(scope), true); guide.close();
  local.setItem(key, JSON.stringify({nickname: '"><img src=x onerror=alert(1)>'.repeat(3), purpose: 'invalid'}));
  guide.open(scope); dialog.click('next');
  assert.doesNotMatch(dialog.innerHTML, /<img src=x/);
  dialog.fields.set('#welcome-nickname', {value: 'a'.repeat(100)});
  dialog.fields.set('input[name="welcome-purpose"]:checked', {value: 'invalid'});
  dialog.click('next'); dialog.click('finish');
  const prefs = JSON.parse(local.getItem(key));
  assert.equal(prefs.nickname.length, 30); assert.equal(prefs.purpose, '');
});
