// A variadic function stored under a fixed type, in a program that also hands functions of that type to a timer.
function wrap(f: (...a: unknown[]) => void): () => void { return f; }
const log = (...a: unknown[]): void => { console.log('n', a.length); };
const g: () => void = log;
setTimeout(g, 0);
const h: () => void = wrap(log); h();
function nextTurn(): Promise<void> { return new Promise((resolve) => { setTimeout(resolve, 1); }); }
void nextTurn().then(() => { g(); });
