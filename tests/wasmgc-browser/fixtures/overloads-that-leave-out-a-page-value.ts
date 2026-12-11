// A method's overloads take a page object, or nothing.
interface Opener {
  open(): string;
  open(signal: AbortSignal): string;
}
class Doors implements Opener {
  open(signal?: AbortSignal): string { return signal ? `with ${signal.aborted}` : "without"; }
}
const opener: Opener = new Doors();
const controller = new AbortController();
console.log(opener.open(), opener.open(controller.signal));
controller.abort();
console.log(opener.open(controller.signal));
