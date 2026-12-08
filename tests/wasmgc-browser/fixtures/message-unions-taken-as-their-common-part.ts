// Members of message unions that are also passed to a function of their common part, `{ type: string }`.
// Taken as the common part: the same objects, with all their fields.
type Status = { type: "up" } | { type: "down"; reason: string; code: number } | { type: "slow"; reason: string };
const seen: { type: string }[] = [];
function note(message: { type: string }): { type: string } { seen.push(message); return message; }
function report(post: (status: Status) => void, reason: string): void {
  post({ type: "up" });
  post({ type: "down", reason, code: 7 });
  post({ type: "slow", reason });
  const longer = { type: "slow" as const, reason, since: 12 };
  post(longer);
}
const told = (status: Status): string => status.type === "up" ? "up" : status.type === "down" ? `${status.reason} ${status.code}` : `${status.reason}?`;
report((status) => console.log(told(status), note(status) === status), "fog");
note({ type: "tick" });
const tock = { type: "tock", count: 2 };
console.log(note(tock) === tock, seen.map((m) => m.type).join(" "), JSON.stringify(seen.filter((m) => m.type !== "slow")));

// Messages from outside, where a member without fields of its own is the common part.
interface Relayed { index: number; axes: number[] }
type Claim = { type: "claim"; tab: string; pad: number };
type Release = { type: "release"; tab: string };
type RollCall = { type: "roll-call" };
type Sample = { type: "sample"; pad: number; sample: Relayed };
type Pads = Claim | Release | RollCall | Sample;
const onMessage = (event: MessageEvent<Pads>): string => {
  const message = event.data;
  switch (message?.type) {
    case "claim": return `${message.tab} ${message.pad}`;
    case "release": return message.tab;
    case "roll-call": return "roll";
    case "sample": return `${message.pad} ${message.sample.axes.length}`;
  }
  return "other";
};
const roll: RollCall = { type: "roll-call" };
console.log(note(roll) === roll);
const claim: Claim = { type: "claim", tab: "a", pad: 2 };
const say = (data: Pads): void => console.log(onMessage(new MessageEvent("message", { data })));
say(claim);
say(roll);
say({ type: "release", tab: "b" });
say({ type: "sample", pad: 1, sample: { index: 1, axes: [1, 2] } });
