// @options: {"interfaceClassArms": true}
// A function written into an interface's optional method through the interface, where the implementations are a class
// that declares the method, a class that does not, and object literals with and without it. JavaScript stores an own
// property each time: on the instance of the declaring class it shadows the method (for calls through the interface
// and through the class), on the other class it is the instance's own member, on a literal its field. A function that
// reads `this` gets the value it was called on; writing undefined takes the member away again.
interface Port {
  readonly width: number;
  bind?(id: number): number;
}
class Quiet implements Port {
  width = 1;
}
class Bound implements Port {
  width = 2;
  bind(id: number): number {
    return id * this.width;
  }
}
const quiet = new Quiet();
const bound = new Bound();
const plain: Port = { width: 3 };
const supplied: Port = { width: 4, bind: (id: number) => id + 40 };
const ports: Port[] = [quiet, bound, plain, supplied];
const report = (label: string): void => {
  console.log(label, ports.map((port) => port.bind?.(5) ?? "none").join(" "));
};
report("before");
console.log(bound.bind(1));
function attach(port: Port, offset: number): void {
  port.bind = (id: number) => id + offset;
}
attach(quiet, 100);
attach(plain, 300);
attach(bound, 200);
report("arrows");
console.log(bound.bind(1));
function attachReading(port: Port): void {
  port.bind = function (this: Port, id: number): number {
    return this.width * 1000 + id;
  };
}
attachReading(bound);
attachReading(supplied);
attachReading(quiet);
report("this");
console.log(bound.bind(1));
function detach(port: Port): void {
  port.bind = undefined;
}
detach(bound);
detach(quiet);
report("detached");
console.log(bound.bind === undefined);
// Through the class's own type after undefined was written through the interface: the own property shadows the
// method, so the optional call answers undefined without evaluating its arguments, and the plain call evaluates them
// and then throws a TypeError.
let evaluated = 0;
const arg = (n: number): number => {
  evaluated++;
  return n;
};
console.log(bound.bind?.(arg(7)) ?? "gone", evaluated);
try {
  bound.bind(arg(8));
} catch (e) {
  console.log(e instanceof TypeError, evaluated);
}
attach(bound, 500);
console.log(bound.bind?.(arg(1)), evaluated);
detach(bound);
console.log(bound.bind?.(arg(2)) === undefined, evaluated);
// A fresh instance has no own property: the optional call is the declared method, with the instance as `this`; a
// function written through the interface that reads `this` gets the instance too.
console.log(new Bound().bind?.(3));
attachReading(bound);
console.log(bound.bind?.(9));
