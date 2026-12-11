// a class that extends a page class is not compiled: the module that registers it starts
export class Beacon extends HTMLElement { onConnect?: () => void; connectedCallback(): void { this.onConnect?.(); } }
class Accept extends UIEvent { constructor() { super('accept'); } }
if (!customElements.get('my-beacon')) { customElements.define('my-beacon', Beacon); }
console.log("started", customElements.get('my-beacon') !== undefined);
function kind(e: unknown): string { return e instanceof Accept ? "accept" : "other"; }
console.log(kind(5), kind({}));
try { new Accept(); console.log("made"); } catch (e) { console.log("threw"); }
