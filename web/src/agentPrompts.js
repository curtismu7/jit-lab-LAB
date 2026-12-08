// The lab's five existing chat calls, expressed as data for the Agent picker and future shared Console.
export const promptOf = (sc) => {
  if (sc.kind === "trip") return "Show my trip";
  if (sc.kind === "refund") return "Refund my fare";
  if (sc.kind === "replay") return "Replay that credential an hour later";
  if (sc.kind === "standing") return "Mint the standing credential";
  if (sc.kind === "revoke") return "Revoke the refund tool";
  return sc.kind;
};
