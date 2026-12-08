// One interface method, implemented with fewer parameters, with more optional ones, and as a literal's function.
interface Closable { close(): void }
class Plain { close(): void { console.log("plain"); } }
class Forced { close(force = false, why?: string): void { console.log("forced", force, why); } }
class Counted { close(times?: number): void { console.log("counted", times === undefined ? "none" : times); } }
class Deep extends Forced { override close(force = true, why = "deep"): void { super.close(force, why); } }

interface Sink { write(text: string, at?: number): number }
class Full { write(text: string, at = 7): number { console.log(text, at); return at; } }
class Short { write(text: string): number { console.log(text); return text.length; } }
class None { write(): number { return 0; } }

function closables(): Closable[] { return [new Plain(), new Forced(), new Counted(), new Deep(), { close: () => console.log("literal") }]; }
for (const c of closables()) c.close();
new Forced().close(true, "direct");

const sinks: Sink[] = [new Full(), new Short(), new None(), { write: (text) => text.length * 2 }];
let side = 0;
for (const s of sinks) console.log(s.write("ab"), s.write("cde", ++side));
console.log(side);
