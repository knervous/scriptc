// @options: {"interfaceClassArms": true}
// An interface's optional method that only some of its implementations have, called with `?.()` through the
// interface: the interface's value is a union of the classes and object literals (each class that lacks the method
// holds an empty slot for it, a literal an optional field). The arms that have the method dispatch, a literal that
// supplies it is called, and the others answer undefined without evaluating the call's arguments. Statement calls and a
// call whose result is used.
interface Port {
  readonly width: number;
  send(n: number): void;
  bind?(id: number): void;
  scale?(by: number): number;
}
class Quiet implements Port {
  width = 1;
  sent = 0;
  send(n: number): void {
    this.sent += n;
  }
}
class Bound implements Port {
  width = 2;
  sent = 0;
  boundTo = -1;
  send(n: number): void {
    this.sent += n * 10;
  }
  bind(id: number): void {
    this.boundTo = id;
  }
  scale(by: number): number {
    return this.width * by;
  }
}
class Lazy implements Port {
  width = 3;
  sent = 0;
  send(n: number): void {
    this.sent -= n;
  }
}
let literalSent = 0;
let literalBound = 0;
function plainLiteral(width: number): Port {
  return {
    width,
    send(n: number): void {
      literalSent += n * width;
    },
  };
}
function bindingLiteral(width: number): Port {
  return {
    width,
    send(n: number): void {
      literalSent += n;
    },
    bind(id: number): void {
      literalBound += id * width;
    },
  };
}
let evaluated = 0;
function arg(n: number): number {
  evaluated++;
  return n;
}
class Link {
  private port?: Port;
  private fresh = false;
  private readonly id: number;
  constructor(id: number) {
    this.id = id;
  }
  attach(port: Port): void {
    this.port = port;
    this.fresh = true;
  }
  flush(): void {
    this.port!.send(1);
    if (this.fresh) {
      this.fresh = false;
      this.port!.bind?.(arg(this.id));
    }
  }
  rebind(id: number): void {
    if (id !== 0 && this.port) this.port.bind?.(arg(id));
  }
  scaled(by: number): number | undefined {
    return this.port!.scale?.(arg(by));
  }
}
const quiet = new Quiet(), bound = new Bound(), lazy = new Lazy();
const link = new Link(7);
const ports: Port[] = [quiet, bound, lazy, plainLiteral(4), bindingLiteral(5)];
for (const port of ports) {
  link.attach(port);
  link.flush();
  link.rebind(port.width * 4);
  console.log(port.width, link.scaled(5) ?? "none", evaluated);
}
link.attach(bound);
link.flush();
link.rebind(9);
console.log(quiet.sent, bound.sent, lazy.sent, bound.boundTo, literalSent, literalBound, evaluated);
