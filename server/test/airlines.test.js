// The default story is the AirGuard Airlines pack (vertical "airlines"). Fresh run, other packs by
// config, unknown vertical, and a retired-names sweep over everything the airline run renders.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';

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

test('default: no config means the airlines pack, AirGuard Airlines', () => {
  clear();
  assert.equal(castModule.DEFAULT_VERTICAL, 'airlines');
  const c = castModule.cast();
  assert.deepEqual({ vertical: c.vertical, brand: c.brand, agentId: c.agentId, personName: c.personName, host: c.host },
    { vertical: 'airlines', brand: 'AirGuard Airlines', agentId: 'passenger-chat-agent', personName: 'Emma Hartley', host: 'airguard' });
  assert.equal(c.downstream, 'https://api.airguard.example');
  const s = castModule.story();
  assert.equal(s.brand, 'AirGuard Airlines');
  assert.match(s.captureStory, /^Emma Hartley asks the agent to check the SkyMiles balance \(get_balance\)/);
});

test('the catalog carries the airline story, and the tool ids and scope names are unchanged', async () => {
  clear();
  const { json } = await call(createApp({ mode: createMode({ forceMock: true }) }), 'GET', '/api/catalog');
  assert.equal(json.story.vertical, 'airlines');
  assert.equal(json.story.brand, 'AirGuard Airlines');
  assert.deepEqual(json.tools, [
    { id: 'get_balance', scope: 'checking:read' }, { id: 'list_transactions', scope: 'checking:read' }, { id: 'transfer', scope: 'transfer:write' },
  ]);
});

test('no old-brand wording anywhere in the airline run (story, catalog, minted claims, replays, talk track, help, example config)', async () => {
  clear();
  const app = createApp({ mode: createMode({ forceMock: true }) });
  const seen = { catalog: JSON.stringify((await call(app, 'GET', '/api/catalog')).json) };
  const world = createWorld();
  const decoded = (t) => Buffer.from(t.split('.')[1], 'base64url').toString();
  const standing = await world.standing();
  const jit = await world.jit('transfer');
  seen.claims = JSON.stringify([standing.claims, jit.claims]) + decoded(standing.token) + decoded(jit.token);
  seen.runs = JSON.stringify([await world.attack('standing', 'get_balance'), await world.attack('jit', 'transfer')]);
  seen.talk = JSON.stringify([TALK_INTRO, TALK_OUTRO, talkLines()]);
  seen.help = JSON.stringify(HELP_SECTIONS);
  seen.example = fs.readFileSync(new URL('../../customer.config.example.json', import.meta.url), 'utf8');
  for (const [where, text] of Object.entries(seen)) assert.deepEqual(retiredIn(text), [], `${where} carries retired wording`);
  assert.match(seen.claims, /passenger-chat-agent/);
  assert.match(seen.claims, /api\.airguard\.example/);
});

test('the older packs still work: each renders its own brand by config', () => {
  const want = { banking: 'Fabrikam Bank', healthcare: 'Fabrikam Health', retail: 'Fabrikam Retail', airlines: 'AirGuard Airlines' };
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
    assert.equal(castModule.story().brand, 'AirGuard Airlines');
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
