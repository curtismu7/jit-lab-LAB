// The talk track is generated here; docs/talk-track.md must match (a repo test pins it).
export const TALK_INTRO = 'The PingAir agent chat compares one credential minted once and held for 30 days with one minted per call for 300 seconds, bound to a single tool. Same attacker, same capture. The MOCK or REAL modal that opens the page says so.';
export const TALK_OUTRO = 'Revoke the tool at the issuer and show that even a fresh JIT credential is refused: TTL and revocation are independent controls.';

export const talkLines = () => [
  { id: 'standing', title: 'The standing credential', say: 'Minted once, held for 30 days, reused on every call. Convenient - and every day it lives is a day a captured copy works.' },
  { id: 'jit', title: 'The JIT credential', say: 'Minted per call, 300 seconds, bound to one tool. The captured copy is dead within minutes; the fresh one cannot be replayed against a different tool.' },
  { id: 'replay', title: 'The replay', say: 'Drag the capture age from minutes to hours. The standing credential keeps being accepted the whole time. That is the whole problem in one slider.' },
  { id: 'revocation', title: 'Revocation', say: 'Revoke the tool at the issuer: even a fresh JIT credential is refused. Short TTL limits the window; revocation closes it.' },
  { id: 'evidence', title: 'The evidence', say: 'The same run appears as a Sequence, Movie reel, Topology, token chain and Flow. Open its Run record for each call and its outcome. The Credential broker tab keeps every original control.' },
  { id: 'start-over', title: 'Start over', say: 'Start over first clears the lab server, then clears the chat and evidence. A failed reset reports the failure and leaves the run on screen.' },
];

export function renderTalkTrackMarkdown() {
  return `# Talk track\n\n${TALK_INTRO}\n\n${talkLines().map((l) => `- **${l.title}.** ${l.say}`).join('\n')}\n\n${TALK_OUTRO}\n`;
}
