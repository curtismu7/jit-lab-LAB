import { promptOf } from "./agentPrompts.js";

export const PROMPTS = ["trip", "refund", "replay", "standing", "revoke"].map((id) => ({
  id, text: promptOf({ kind: id }), outcome: id === "revoke" ? "refused" : "allowed",
}));
const prompt = (id) => PROMPTS.find((p) => p.id === id).text;

// Content only: ConsumerViews and SiteHome own every layout and interaction.
export default {
  story: {
    header: "JIT Ephemeral Credentials: how long does a captured credential stay useful?",
    lead: "Ask the passenger agent for a trip, a refund or a credential replay. See a five-minute JIT credential beside a 30-day standing credential, and why the captured one matters.",
  },
  nav: [
    { label: "Your trip", prompt: prompt("trip") },
    { label: "Credential replay", prompt: prompt("replay") },
  ],
  hero: {
    title: "PingAir Airlines",
    blurb: "Your passenger agent can mint a just-in-time credential for your trip, compare it with a long-lived standing credential, and show what happens when a captured copy is replayed.",
  },
  section: "Ask about your credential journey",
  cards: [
    { id: "trip", title: "Protect your trip request", sub: "Give the agent a tool-bound credential that expires in five minutes.", cta: "Ask about my trip", prompt: prompt("trip") },
    { id: "refund", title: "Use a credential once", sub: "See a refund request use a fresh, short-lived credential immediately.", cta: "Ask about my fare", prompt: prompt("refund") },
    { id: "replay", title: "Compare a captured credential", sub: "Replay standing and JIT copies one hour later and compare the outcomes.", cta: "Replay the credentials", prompt: prompt("replay") },
  ],
  trips: { title: "Prefer a bigger conversation?", blurb: "Expand the passenger assistant from its corner to a page of its own.", cta: "Ask about my trip", prompt: prompt("trip") },
  assistant: "Passenger agent",
  fine: "This airline, passenger and credential journey are made up for this lab. No prices are offered and no flight is booked. Mock uses only its local teaching engine; the optional Real standing mint is separately labelled.",
};
