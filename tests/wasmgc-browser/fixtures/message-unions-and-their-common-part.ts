// Message unions that are type arguments of a class which asks for their common part, `{ type: string }`: each member keeps
// its fields and its own layout, here and in other unions with a member that is the common part.
type Shared = { type: "ready" } | { type: "error"; message: string; fatal: boolean };
type Answer = Shared | { type: "map-ready"; zone: string; splats: number } | { type: "field-ready"; zone: string };
type Order = { type: "open"; width: number } | { type: "clear" };

class View<Req extends { type: string }, Res extends { type: string }> {
  readonly sent: Req[] = [];
  readonly answer: (message: Res) => string;
  constructor(answer: (message: Res) => string) { this.answer = answer; }
  send(request: Req): void { this.sent.push(request); }
  receive(message: Res): string { return `${message.type}:${this.answer(message)}`; }
}
function describe(message: Answer | undefined): string {
  switch (message?.type) {
    case "ready": return "up";
    case "error": return `${message.message}/${message.fatal}`;
    case "map-ready": return `${message.zone} ${message.splats}`;
    case "field-ready": return message.zone;
  }
  return "none";
}
function scene(post: (message: Answer) => void, zone: string): void {
  post({ type: "ready" });
  post({ type: "map-ready", zone, splats: 3 });
  post({ type: "field-ready", zone });
  post({ type: "error", message: "lost", fatal: false });
}
const view = new View<Order, Answer>(describe);
scene((message) => console.log(view.receive(message)), "harbor");
view.send({ type: "open", width: 4 });
view.send({ type: "clear" });
console.log(JSON.stringify(view.sent), describe(undefined));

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
const claim: Claim = { type: "claim", tab: "a", pad: 2 };
const say = (data: Pads): void => console.log(onMessage(new MessageEvent("message", { data })));
say(claim);
say(roll);
say({ type: "release", tab: "b" });
say({ type: "sample", pad: 1, sample: { index: 1, axes: [1, 2] } });
