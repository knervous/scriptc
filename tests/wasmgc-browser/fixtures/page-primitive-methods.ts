// Methods of the numbers, strings and booleans a page object's members answer, the object typed and untyped.
const url = new URL("http://example.test:81/some/path");
const { signal } = new AbortController();
console.log(url.port.padStart(6, "0"), signal.aborted.toString(), performance.timeOrigin.toFixed(0).length);
const page: any = { url, signal, list: new Headers({ a: "1" }) };
console.log(page.url.port.padStart(6, "0"), page.url.pathname.split("/").length, page.signal.aborted.toString(), page.list.get("a").padStart(2, "0"));
