'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { runInNewContext } = require('node:vm');
const { webcrypto } = require('node:crypto');
const { prepareFitnessPage } = require('../lib/fitness-page.cjs');

// Synthetic markers only. Never write a decrypted production page to disk.
const fixture = `<div id="weeklyBoard"></div><p id="syncStatus"></p><button id="allRecordsButton"></button>
<script>var root = {}; root.FitnessSync={next(){return this.crypto.randomUUID()}};</script>
<script>
function renderSyncStatus(info){$('#syncStatus').dataset.state=info.status;}
function renderHistory(){}
function day(d) {
  return new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Shanghai", year:"numeric",month:"2-digit",day:"2-digit"}).format(d).replaceAll('-','/');
}
function entry(){return crypto.randomUUID()}
function last(groups){return groups.at(-1)}
function own(o,k){return Object.hasOwn(o,k)}
function clear(el){el.replaceChildren();}
</script>`;

function load() {
  const note = { firstChild: {}, lastChild: {} };
  const status = { dataset: {}, textContent: 'offline' };
  const button = {};
  const document = {
    getElementById: id => ({ trainingNotice: note, syncStatus: status, allRecordsButton: button })[id],
    addEventListener: (_, cb) => { document.ready = cb; },
    querySelector: () => null
  };
  const ctx = { document, records: [{}, {}], $: () => status, Intl: null,
    crypto: {getRandomValues: webcrypto.getRandomValues.bind(webcrypto)} };
  for (const [, script] of prepareFitnessPage(fixture).matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) {
    runInNewContext(script, ctx);
  }
  return { ctx, note, button };
}

test('only the known private app is adapted, exactly once', () => {
  const output = prepareFitnessPage(fixture);
  assert.match(output, /data-training-compat/);
  assert.equal(prepareFitnessPage(output), output);
  for (const html of ['<form></form>', fixture.replace('weeklyBoard', 'other')]) {
    assert.equal(prepareFitnessPage(html), html);
  }
});

test('training dates follow Shanghai midnight without depending on locale formatting', () => {
  const { ctx } = load();
  assert.equal(ctx.day(new Date('2026-12-31T15:59:59Z')), '2026/12/31');
  assert.equal(ctx.day(new Date('2026-12-31T16:00:00Z')), '2027/01/01');
  assert.equal(ctx.day(new Date('2024-02-28T16:00:00Z')), '2024/02/29');
  assert.equal(ctx.last({0:'a', length:1}), 'a');
  assert.equal(ctx.own(Object.create({a:1}), 'a'), false);
  const element = {textContent:'a'};
  ctx.clear(element);
  assert.equal(element.textContent, '');
});

test('new entries and queued operations get distinct IDs without randomUUID', () => {
  const { ctx } = load();
  const id = ctx.entry();
  const op = ctx.root.FitnessSync.next.call({crypto:ctx.crypto});
  for (const value of [id,op]) {
    assert.match(value, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  }
  assert.notEqual(id, op);
  ctx.crypto = {randomUUID: () => 'native'};
  assert.equal(ctx.entry(), 'native');
});

test('failed initialization, offline and synced states are distinguishable; total ignores date filter', () => {
  const { ctx, note, button } = load();
  ctx.document.ready();
  assert.match(note.firstChild.textContent, /未加载完成/);
  ctx.renderSyncStatus({status:'offline'});
  assert.equal(note.hidden, false);
  assert.equal(note.lastChild.hidden, false);
  ctx.renderSyncStatus({status:'synced'});
  assert.equal(note.hidden, true);
  ctx.renderHistory();
  assert.equal(button.textContent, '全部记录（2）');
  ctx.records = [];
  ctx.renderHistory();
  assert.equal(button.textContent, '全部记录');
});
