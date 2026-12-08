import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const ROOT = path.resolve(import.meta.dirname, '..');
const pin = fs.readFileSync(path.join(ROOT, 'server/src/recordings/recordings.sha256'), 'utf8');
test('vendored recordings are byte-for-byte canonical', () => {
  let checked = 0;
  for (const line of pin.split('\n')) {
    const match = /^([a-f0-9]{64})  (.+)$/.exec(line);
    if (!match) continue;
    const [, expected, name] = match;
    const folder = name.endsWith('.jsx') || name.endsWith('.css') ? 'web/src/recordings' : 'server/src/recordings';
    const actual = createHash('sha256').update(fs.readFileSync(path.join(ROOT, folder, name))).digest('hex');
    assert.equal(actual, expected, `${folder}/${name}: re-vendor the canonical kit; never edit its copy`);
    checked += 1;
  }
  assert.equal(checked, 7);
});
