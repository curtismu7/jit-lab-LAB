// The default story comes from the shared airline brand (vertical "airlines"). Fresh run, other packs by
// config, unknown vertical, and a retired-names sweep over everything the airline run renders.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { AIRLINE, findRetiredNames } from '../src/brand/airlineBrand.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jitl-cast-'));
const CONFIG = path.join(dir, 'customer.config.json'); // never created unless a test writes it
process.env.CUSTOMER_CONFIG = CONFIG;
const castModule = await import('../src/cast.js');
const { createApp } = await import('../src/app.js');
const { createMode } = await import('../src/mode.js');
const { createWorld } = await import('../src/broker.js');
const { talkLines, TALK_INTRO, TALK_OUTRO } = await import('../src/talkTrack.js');
const { HELP_SECTIONS } = await import('../../web/src/helpContent.js');

const write = (cfg) => fs.writeFileSync(CONFIG, typeof cfg === 'string' ? cfg : JSON.stringify(cfg));
const clear = () => fs.rmSync(CONFIG, { force: true });
before(clear);
after(() => fs.rmSync(dir, { recursive: true, force: true }));

const RETIRED = ['Fabrikam', 'Alex Person', 'personal-agent', 'Meridian', 'Northwind', 'Contoso', 'Harbor', 'Vellum', 'Skyline Air', 'Tessera', 'Bank', 'Health', 'Retail'];
const retiredIn = (text) => RETIRED.filter((w) => new RegExp(`\\b${w}\\b`, 'i').test(text));

const call = async (app, method, p, body) => {
  const server = createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    const res = await fetch(`http://127.0.0.1:${port}${p}`, {
      method, headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: await res.json().catch(() => null) };
  } finally { await new Promise((r) => server.close(r)); }
};

test('default: no config means the airlines shared-brand pack', () => {
  clear();
  assert.equal(castModule.DEFAULT_VERTICAL, 'airlines');
  const c = castModule.cast();
  assert.deepEqual({ vertical: c.vertical, brand: c.brand, agentId: c.agentId, personName: c.personName, host: c.host },
    { vertical: 'airlines', brand: AIRLINE.name, agentId: 'passenger-chat-agent', personName: 'Emma Hartley', host: AIRLINE.host });
  assert.equal(c.downstream, `https://api.${AIRLINE.host}.example`);
  const s = castModule.story();
  assert.equal(s.brand, AIRLINE.name);
  assert.match(s.captureStory, /^Emma Hartley asks the agent to look up her upcoming trip \(get_itinerary\)/);
});

test('the catalog carries the airline story and the airline tools and scopes', async () => {
  clear();
  const { json } = await call(createApp({ mode: createMode({ forceMock: true }) }), 'GET', '/api/catalog');
  assert.equal(json.story.vertical, 'airlines');
  assert.equal(json.story.brand, AIRLINE.name);
  assert.deepEqual(json.tools, [
    { id: 'get_itinerary', scope: 'itinerary:read' }, { id: 'get_member_profile', scope: 'loyalty:read' }, { id: 'issue_refund', scope: 'refund:write' },
  ]);
});

test('no old-brand wording anywhere in the airline run (story, catalog, minted claims, replays, talk track, help, example config)', async () => {
  clear();
  const app = createApp({ mode: createMode({ forceMock: true }) });
  const seen = { catalog: JSON.stringify((await call(app, 'GET', '/api/catalog')).json) };
  const world = createWorld();
  const decoded = (t) => Buffer.from(t.split('.')[1], 'base64url').toString();
  const standing = await world.standing();
  const jit = await world.jit('issue_refund');
  seen.claims = JSON.stringify([standing.claims, jit.claims]) + decoded(standing.token) + decoded(jit.token);
  seen.runs = JSON.stringify([await world.attack('standing', 'get_itinerary'), await world.attack('jit', 'issue_refund')]);
  seen.talk = JSON.stringify([TALK_INTRO, TALK_OUTRO, talkLines()]);
  seen.help = JSON.stringify(HELP_SECTIONS);
  seen.example = fs.readFileSync(new URL('../../customer.config.example.json', import.meta.url), 'utf8');
  seen.contentPack = fs.readFileSync(new URL('../../content-pack.json', import.meta.url), 'utf8');
  for (const [where, text] of Object.entries(seen)) {
    if (where !== 'contentPack') assert.deepEqual(retiredIn(text), [], `${where} carries retired wording`);
    assert.deepEqual(findRetiredNames(text), [], `${where} carries a retired airline name`);
  }
  assert.match(seen.claims, /passenger-chat-agent/);
  assert.ok(seen.claims.includes(`api.${AIRLINE.host}.example`));
});

test('the older packs still work: each renders its own brand by config', () => {
  const want = { banking: 'Fabrikam Bank', healthcare: 'Fabrikam Health', retail: 'Fabrikam Retail', airlines: AIRLINE.name };
  for (const [vertical, brand] of Object.entries(want)) {
    write({ vertical });
    const s = castModule.story();
    assert.equal(s.vertical, vertical);
    assert.equal(s.brand, brand);
    assert.ok(!/\{\{/.test(JSON.stringify(s)), `${vertical}: undefined token`);
  }
  write({ vertical: 'banking' });
  assert.equal(castModule.cast().agentId, 'personal-agent');
  assert.equal(castModule.cast().downstream, 'https://api.fabrikam.example');
});

test('an unknown or malformed vertical falls back to the airline default and does not crash', () => {
  for (const cfg of [{ vertical: 'spaceflight' }, { vertical: 7 }, { vertical: ['banking'] }, { vertical: '__proto__' }, { vertical: 'constructor' }, 'not json', 'null', '[]']) {
    write(cfg);
    assert.equal(castModule.cast().vertical, 'airlines', JSON.stringify(cfg));
    assert.equal(castModule.story().brand, AIRLINE.name);
  }
});

test('a saved config with only a cast block keeps working: its own brand over the default pack', () => {
  write({ cast: { brand: 'Fabrikam Bank', agentId: 'personal-agent', personName: 'Alex Person', host: 'fabrikam' } });
  const s = castModule.story();
  assert.equal(s.vertical, 'airlines');
  assert.equal(s.brand, 'Fabrikam Bank');
  assert.match(s.captureStory, /^Alex Person asks/);
  write({ cast: { brand: 'Long '.repeat(40), personName: 'N'.repeat(200) } });
  assert.ok(castModule.cast().brand.length <= 60);
  assert.ok(castModule.cast().personName.length <= 60);
  clear();
});

// Banking vocabulary on an airline page: the tool picker once offered get_balance (checking:read) and transfer.
// Underscores and colons are split first, because get_balance / checking:read are single words to \b.
const BANKING = /\b(balance|transfer|checking|account|ledger|payment|wire)\b/gi;
const bankingIn = (text) => [...new Set(String(text).replace(/[_:]/g, ' ').match(BANKING)?.map((w) => w.toLowerCase()) ?? [])];

test('positive control: the banking sweep catches the old picker line and the banking pack tools', () => {
  assert.deepEqual(bankingIn('get_balance (checking:read)'), ['balance', 'checking']);
  assert.deepEqual(bankingIn('[{"id":"get_balance","scope":"checking:read"},{"id":"transfer","scope":"transfer:write"}]'), ['balance', 'checking', 'transfer']);
});

test('the default airlines run carries no banking words: tool list, scopes, minted claims, replays, story', async () => {
  clear();
  const app = createApp({ mode: createMode({ forceMock: true }) });
  const cat = (await call(app, 'GET', '/api/catalog')).json;
  const world = createWorld();
  const decoded = (t) => Buffer.from(t.split('.')[1], 'base64url').toString();
  const runs = [];
  const claims = [];
  for (const t of cat.tools) {
    const j = await world.jit(t.id);
    claims.push(j.claims, decoded(j.token));
    runs.push(await world.attack('jit', t.id), await world.attack('standing', t.id));
  }
  const s = await world.standing();
  claims.push(s.claims, decoded(s.token));
  const seen = {
    tools: JSON.stringify(cat.tools), story: JSON.stringify(cat.story), claims: JSON.stringify(claims), runs: JSON.stringify(runs),
    contentPack: fs.readFileSync(new URL('../../content-pack.json', import.meta.url), 'utf8'),
  };
  assert.ok(cat.tools.length >= 3);
  for (const [where, text] of Object.entries(seen)) assert.deepEqual(bankingIn(text), [], `${where} carries banking wording`);
});

test('the finance pack keeps its own tools, scopes and wording', async () => {
  write({ vertical: 'banking' });
  const app = createApp({ mode: createMode({ forceMock: true }) });
  const { json } = await call(app, 'GET', '/api/catalog');
  assert.equal(json.story.vertical, 'banking');
  assert.deepEqual(json.tools, [
    { id: 'get_balance', scope: 'checking:read' }, { id: 'list_transactions', scope: 'checking:read' }, { id: 'transfer', scope: 'transfer:write' },
  ]);
  const world = createWorld();
  assert.equal((await world.jit('transfer')).claims.scope, 'transfer:write');
  assert.equal((await world.standing()).claims.scope, 'checking:read checking:read transfer:write');
  assert.match(json.story.captureStory, /check a balance/);
  const r = await call(app, 'POST', '/api/mint', { kind: 'jit', tool: 'get_itinerary' });
  assert.notEqual(r.status, 200, 'an airline tool id is not offered by the finance pack');
  clear();
});
