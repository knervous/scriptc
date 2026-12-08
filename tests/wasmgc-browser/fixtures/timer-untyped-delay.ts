// A timer's delay that arrives untyped converts as in JavaScript: undefined is no delay, "40" is 40.
const config = JSON.parse('{ "text": "40", "none": null, "number": 80 }') as any;
setTimeout(() => console.log("number"), config.number);
setTimeout(() => console.log("text"), config.text);
setTimeout(() => console.log("missing"), config.missing);
setTimeout(() => console.log("null"), config.none);
let ticks = 0;
const every = setInterval(() => { if (++ticks === 2) { clearInterval(every); console.log("interval"); } }, config.text);
