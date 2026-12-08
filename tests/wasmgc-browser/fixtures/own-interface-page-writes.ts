// A write to a member of a page object typed by the program's own interface reaches the page object.
interface Signal {
  readonly aborted: boolean;
  onabort: (() => void) | null;
}
interface Notice {
  readonly type: string;
  readonly defaultPrevented: boolean;
  returnValue: boolean;
}

const controller = new AbortController();
const signal: Signal = controller.signal as unknown as Signal;
let heard = 0;
signal.onabort = () => {
  heard++;
};
console.log(typeof controller.signal.onabort, typeof signal.onabort);
controller.abort();
console.log(heard);

const other = new AbortController();
const quiet = other.signal as unknown as Signal;
quiet.onabort = () => {
  heard += 10;
};
quiet.onabort = null;
other.abort();
console.log(heard, other.signal.onabort);

const event = new Event("ping", { cancelable: true });
const notice = event as unknown as Notice;
notice.returnValue = false;
console.log(event.defaultPrevented, notice.type);

// A record the program made is only a record.
const own: Notice = { type: "own", defaultPrevented: false, returnValue: true };
own.returnValue = false;
console.log(own.returnValue, own.defaultPrevented);
