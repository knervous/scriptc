// JavaScript async methods over plain ones whose promise is untyped, called through typed, untyped and `super` receivers.
class Loader {
  constructor() { this.path = "/"; }
  load(url, done) { done(this.path + url); }
  /** @param {string} url @return {Promise<any>} */
  loadAsync(url) {
    const scope = this;
    return new Promise(function (resolve) { scope.load(url, resolve); });
  }
  /** @return {Promise<any>} */
  close() { return Promise.resolve("closed"); }
  /** @param {number} n */
  async size(n) { return n; }
}
class Texture { constructor(name) { this.name = name; } }
class TextureLoader extends Loader {
  /** @param {string} url @return {Promise<Texture>} */
  async loadAsync(url) {
    const text = await super.loadAsync(url);
    return new Texture(text.toUpperCase());
  }
  async close() { this.path = "gone"; }
  /** @param {number} n */
  size(n) { return Promise.resolve(n * 2); }
}
class Failing extends TextureLoader {
  async loadAsync(url) {
    if (url === "bad") throw new Error("cannot load " + url);
    const texture = await super.loadAsync(url);
    texture.name += "?";
    return texture;
  }
}
export async function main() {
  for (const loader of [new Loader(), new TextureLoader(), new Failing()]) {
    const got = await loader.loadAsync("a");
    console.log(typeof got === "string" ? got : got.name, await loader.size(4), await loader.close(), loader.path);
  }
  const untyped = JSON.parse("[]");
  untyped.push(new Failing());
  console.log((await untyped[0].loadAsync("b")).name);
  await untyped[0].loadAsync("bad").catch((e) => console.log(e.message));
  const method = untyped[0].loadAsync;
  console.log(typeof method, (await method.call(new Failing(), "c")).name);
}
