import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as castModule from '../src/cast.js';

const { VERTICALS, renderStory } = castModule;

test('stories: four vertical packs, every {{token}} is defined by the pack cast + tools', () => {
  assert.deepEqual(Object.keys(VERTICALS).sort(), ['airlines', 'banking', 'healthcare', 'retail']);
  for (const [name, v] of Object.entries(VERTICALS)) {
    const s = renderStory(name, v.cast);
    for (const field of ['brand', 'person', 'captureStory']) {
      assert.ok(!/\{\{/.test(s[field]), `${name}/${field}: undefined token in "${s[field]}"`);
      assert.match(s[field], /\S/, `${name}/${field}: empty`);
    }
    for (const t of s.tools) assert.ok(!/\{\{/.test(t), `${name}/tools: undefined token ${t}`);
    assert.ok(Object.values(s.toolNotes).every((n) => /\S/.test(n)), `${name}: empty tool note`);
  }
});

test('stories: a token the pack cast or the tool list does not define is left in place (so the test above catches it)', () => {
  const s = renderStory('banking', { brand: 'X' });
  assert.match(s.person, /\{\{cast\.personName\}\}/);
  assert.ok(Object.hasOwn(VERTICALS, 'airlines'));
  assert.match(renderStory('airlines', VERTICALS.airlines.cast).captureStory, /get_itinerary/);
});
