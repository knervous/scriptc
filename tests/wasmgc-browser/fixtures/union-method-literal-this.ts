// @options: {"interfaceClassArms": true}
// An interface's method called through a value that may be a class instance or an object literal built at the
// interface's layout: a literal's method is a function field, called with the literal as `this`, as JavaScript calls
// every member function with its holder. Method shorthand, function expressions and a function declaration stored by
// name read their receiver; arrows close over their own values. Both a plain call and an optional method's `?.()`
// call, where some implementations have no such method.
interface Gauge {
  readonly level: number;
  read(n: number): number;
  scaled?(by: number): number;
}
class Fixed implements Gauge {
  level = 1;
  read(n: number): number {
    return n + this.level;
  }
}
class Scaled implements Gauge {
  level = 2;
  read(n: number): number {
    return n * this.level;
  }
  scaled(by: number): number {
    return this.level * by;
  }
}
function shorthand(level: number): Gauge {
  return {
    level,
    read(n: number): number {
      return n - this.level;
    },
    scaled(by: number): number {
      return this.level * by + 0.5;
    },
  };
}
function expressions(level: number): Gauge {
  return {
    level,
    read: function (n: number): number {
      return n * 100 + this.level;
    },
    scaled: function (by: number): number {
      return this.level * by + 0.25;
    },
  };
}
function arrows(level: number): Gauge {
  return { level, read: (n: number) => n + level * 1000, scaled: (by: number) => by + level * 10 };
}
function scaledByLevel(this: Gauge, by: number): number {
  return this.level * by * 2;
}
function declared(level: number): Gauge {
  return { level, read: (n: number) => n, scaled: scaledByLevel };
}
const gauges: Gauge[] = [
  new Fixed(),
  new Scaled(),
  shorthand(3),
  expressions(4),
  arrows(5),
  declared(6),
  { level: 7, read: (n: number) => -n },
];
for (const gauge of gauges) console.log(gauge.level, gauge.read(7), gauge.scaled?.(3) ?? "none");
let total = 0;
for (const gauge of gauges) total += gauge.read(gauge.level);
console.log(total);

// A literal's method that writes through `this`, beside a class: the plain call, and an optional method no class has.
interface Counter {
  count: number;
  bump(by: number): number;
  reset?(): void;
}
class Tally implements Counter {
  count = 0;
  bump(by: number): number {
    this.count += by;
    return this.count;
  }
}
const literal: Counter = {
  count: 10,
  bump(by: number): number {
    this.count += by * 2;
    return this.count;
  },
  reset(): void {
    this.count = -1;
  },
};
const counters: Counter[] = [new Tally(), literal, { count: 20, bump: (by: number) => by }];
for (const counter of counters) console.log(counter.bump(1), counter.bump(2));
console.log(counters.map((counter) => counter.count).join(","), literal.count);
for (const counter of counters) counter.reset?.();
console.log(counters.map((counter) => counter.count).join(","), literal.count);
