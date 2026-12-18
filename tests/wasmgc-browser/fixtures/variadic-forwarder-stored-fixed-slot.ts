// A forwarder made with a typed rest parameter, stored as a method of no
// parameters, in a program that hands another no-parameter function to a
// listener list whose callbacks take one argument.
function forwarder(label: string, log: string[]): (...args: number[]) => number {
  return (...args: number[]): number => {
    log.push(`${label}(${args.join(",")})`);
    return args.length;
  };
}

interface Device {
  reset(): void;
  write(value: number): void;
}

const log: string[] = [];
const device: Device = { reset: forwarder("reset", log), write: forwarder("write", log) };

const listeners: ((tick: number) => void)[] = [];
function onTick(listener: (tick: number) => void): void {
  listeners.push(listener);
}
let ticks = 0;
const count = (): void => {
  ticks++;
};
onTick(count);

device.reset();
device.write(7);
for (const listener of listeners) listener(1);
console.log(log.join(" "), ticks);
