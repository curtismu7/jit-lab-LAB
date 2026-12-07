// The cast: who the lab's story is about. The default is the shared PingAir Airlines pack (vertical
// "airlines"); stories.json also carries the banking, healthcare and retail packs. A pack's own
// `cast` block holds its default brand, agent, person and host.
// customer.config.json (optional, git-ignored) overrides it. Read on every request so an edit shows
// on reload. Read: `vertical` (a pack id; anything unknown falls back to the default) and the four
// cast values; everything else is ignored. Values are cleaned text, never markup.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanText } from './safety.js';
import { AIRLINE } from './brand/airlineBrand.js';

const FILE = process.env.CUSTOMER_CONFIG || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../customer.config.json');
const readData = (name) => JSON.parse(fs.readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8'));

export const VERTICALS = readData('stories.json').verticals;
export const DEFAULT_VERTICAL = 'airlines';
// Each pack carries its own tools and scopes (`scopedTools`); a {{tool.x}} token may name any pack's tool.
const TOOL_IDS = [...new Set(Object.values(VERTICALS).flatMap((v) => v.scopedTools.map((t) => t.id)))];

export const verticalId = (v) => (typeof v === 'string' && Object.hasOwn(VERTICALS, v) ? v : DEFAULT_VERTICAL);

export function cast() {
  let j = {};
  try { j = JSON.parse(fs.readFileSync(FILE, 'utf8')) ?? {}; } catch { /* no config: the default pack */ }
  const vertical = verticalId(j.vertical);
  const D = vertical === DEFAULT_VERTICAL
    ? { ...VERTICALS[vertical].cast, brand: AIRLINE.name, host: AIRLINE.host }
    : VERTICALS[vertical].cast;
  const c = j.cast ?? {};
  const hostOk = (v) => typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v);
  const host = hostOk(c.host) ? c.host : D.host;
  return {
    vertical,
    brand: cleanText(c.brand, 60) || D.brand,
    agentId: hostOk(c.agentId) ? c.agentId : D.agentId,
    personName: cleanText(c.personName, 60) || D.personName,
    host,
    loyaltyProgram: vertical === DEFAULT_VERTICAL ? AIRLINE.loyaltyProgram : D.loyaltyProgram,
    downstream: `https://api.${host}.example`,
  };
}

// Fill a pack's {{cast.x}} / {{tool.id}} tokens. A token nothing defines is left in place, which
// the pack-completeness test catches.
export function renderStory(vertical, c) {
  vertical = verticalId(vertical);
  if (vertical === DEFAULT_VERTICAL) c = { brand: AIRLINE.name, host: AIRLINE.host, loyaltyProgram: AIRLINE.loyaltyProgram, ...c };
  const v = VERTICALS[vertical];
  const fill = (s) => String(s).replace(/\{\{(cast|tool)\.([A-Za-z0-9_]+)\}\}/g, (m, ns, k) => {
    if (ns === 'cast') return Object.hasOwn(c, k) && typeof c[k] === 'string' ? c[k] : m;
    return TOOL_IDS.includes(k) ? k : m;
  });
  return {
    vertical: verticalId(vertical), brand: fill(v.brand), person: fill(v.person), tools: v.tools.map(fill),
    toolNotes: Object.fromEntries(Object.entries(v.toolNotes ?? {}).map(([id, note]) => [id, fill(note)])), captureStory: fill(v.captureStory),
  };
}

// The tools (id + scope) the configured pack offers: the picker, the minted claims and the replays use these.
export const tools = () => VERTICALS[cast().vertical].scopedTools;

export const story = () => { const c = cast(); return renderStory(c.vertical, c); };
