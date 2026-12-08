// Auto Story: the shared script reads the same five prompt strings as the chat. No lab driver or hold.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseOverrides } from './story/captions.js';
import { buildAutoStory, toApi } from './story/autoScript.js';
import { createWorld } from './broker.js';
import { hopsForMint, hopsForRevoke } from './hops.js';
import site, { PROMPTS } from '../../web/src/site.js';

export const CAPTIONS_PATH = fileURLToPath(new URL('../../story/captions.md', import.meta.url));

export async function storyResponse(path = CAPTIONS_PATH) {
  try {
    const overrides = readFileSync(path, 'utf8');
    const words = parseOverrides(overrides);
    const world = createWorld();
    const mint = await world.jit('get_itinerary');
    const first = hopsForMint({ ...mint, kind: 'jit', toolId: 'get_itinerary', ttlS: 300, said: PROMPTS[0].text, source: 'mock' });
    world.revokeTool('issue_refund');
    const fresh = await world.attack('jit', 'issue_refund', { captureAgeS: 0 });
    const second = hopsForRevoke({ note: 'issue_refund revoked at the issuer: even a fresh JIT credential for it is refused' }, PROMPTS[0].text, fresh);
    const built = buildAutoStory({ site, prompts: PROMPTS, runs: [first, second], mode: 'mock', overrides: words });
    if (built.problems.length || built.unknownOverrides.length) return { status: 500, body: { error: 'Story could not be built', problems: built.problems, unknownOverrides: built.unknownOverrides } };
    return { status: 200, body: toApi(built, words) };
  } catch (e) {
    return { status: 500, body: { error: e?.name === 'CaptionsError' ? `Story wording could not be read: ${e.message}` : 'Story could not be read: the wording file is missing or unreadable.' } };
  }
}
