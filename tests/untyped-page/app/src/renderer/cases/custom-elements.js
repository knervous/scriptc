// @ts-nocheck
console.log(typeof customElements, typeof customElements.get, customElements.get("a-b"));
class El extends HTMLElement { connectedCallback() { this.x?.(); } }
console.log(typeof El);
if (!customElements.get("a-b")) customElements.define("a-b", El);
console.log(typeof customElements.get("a-b"));
