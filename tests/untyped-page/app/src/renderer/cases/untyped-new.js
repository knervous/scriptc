// @ts-nocheck
// A page constructor held as an untyped value.
const id = (x) => x;
function make() {
  const w = arguments.length > 0 ? arguments[0] : id(window);
  const DOMParser = w.DOMParser, Url = w.URL, held = { Event: w.CustomEvent };
  return { parse: (text) => new DOMParser().parseFromString(text, "text/html"), url: (s) => new Url(s, "https://a.example/b/"), event: (type, detail) => new held.Event(type, { detail }) };
}
const made = make();
console.log(made.parse("<p>one</p>").body.innerHTML, made.url("c?d=1").href, made.event("q", 7).detail, made.event("q", 7).type);
try { const no = id(document).body; new no(); } catch (e) { console.log(e instanceof TypeError); }
// `instanceof` a constructor held untyped.
const same = (x) => x, windowOf = (e) => e?.ownerDocument?.defaultView ?? window, button = document.createElement("button");
console.log("instance", same(button) instanceof windowOf(button).HTMLElement, same(button) instanceof same(HTMLInputElement), [5, "x", undefined, null, {}, [], () => 1, document, window].map((x) => x instanceof windowOf(x).HTMLElement).join());
console.log("builtins", same([]) instanceof same(window).Array, same({}) instanceof same(window).Array, same({}) instanceof same(window).Object, same(5) instanceof same(window).Object);
try { console.log(same(button) instanceof same(5)); } catch (e) { console.log(e instanceof TypeError); }
console.log("names", same(window).Array.name, same(window).HTMLElement.name, same(window).DOMParser.name);
