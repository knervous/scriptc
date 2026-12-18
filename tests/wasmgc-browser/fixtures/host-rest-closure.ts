// @options: {"hostHandles": true}
// A compiled function with a rest parameter handed to the host as a callback (setTimeout's extra arguments reach it
// as the rest). Same output as Node.
const handler: (...args: Array<unknown>) => void = (...args) => { console.log(args.length, args.join(",")); };
setTimeout(handler, 0, 1, "two");
