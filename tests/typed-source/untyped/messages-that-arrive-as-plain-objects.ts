// Classes with public data only, whose values the program also takes from unknown (`message as Message`): a message sent
// to a worker arrives as a plain object with the same fields, and the code that reads it is the code that made it.
export {};
const enum Kind { Request, Reply, Event }
class RequestMessage {
  public readonly type = Kind.Request;
  constructor(public readonly id: number, public readonly method: string, public readonly args: unknown[]) { }
}
class ReplyMessage {
  public readonly type = Kind.Reply;
  constructor(public readonly id: number, public readonly res: unknown, public readonly err: unknown) { }
}
class EventMessage {
  public readonly type = Kind.Event;
  constructor(public readonly id: number, public readonly event: unknown) { }
}
type Message = RequestMessage | ReplyMessage | EventMessage;
class Protocol {
  private readonly pending: { [id: number]: string } = {};
  constructor(private readonly post: (message: unknown) => void) { }
  request(id: number, method: string, args: unknown[]): void { this.pending[id] = method; this.post(new RequestMessage(id, method, args)); }
  handleMessage(message: unknown): void {
    if (!message || !(message as Message).id) { console.log("not a message"); return; }
    this.handle(message as Message);
  }
  private handle(msg: Message): void {
    switch (msg.type) {
      case Kind.Request: return this.onRequest(msg);
      case Kind.Reply: return this.onReply(msg);
      case Kind.Event: console.log("event", msg.id, JSON.stringify(msg.event)); return;
    }
  }
  private onRequest(request: RequestMessage): void {
    console.log("request", request.id, request.method, request.args.length);
    this.post(new ReplyMessage(request.id, request.args.length * 2, undefined));
    this.post(new EventMessage(request.id, { done: request.method }));
  }
  private onReply(reply: ReplyMessage): void {
    console.log("reply", reply.id, this.pending[reply.id], reply.res, reply.err === undefined, reply instanceof ReplyMessage);
  }
}
// What postMessage delivers: a structured clone, a plain object without the class.
const wire: unknown[] = [];
const sender = new Protocol((message) => wire.push(JSON.parse(JSON.stringify(message))));
const receiver = new Protocol((message) => wire.push(JSON.parse(JSON.stringify(message))));
sender.request(7, "$compute", [1, 2, 3]);
receiver.handleMessage(wire.shift());
sender.handleMessage(wire.shift());
sender.handleMessage(wire.shift());
sender.handleMessage({ other: true });
const made = new RequestMessage(1, "$own", []);
receiver.handleMessage(made);
console.log(made.method, made.type, made instanceof RequestMessage, Object.keys(made).length);
