// A promise whose executor is a bound function, as React DOM waits for an image before a view transition:
// `new Promise(waitForImageToLoad.bind(image))`, the image's own load and error listeners settling it.
function waitForImageToLoad(resolve) {
  this.addEventListener("load", resolve);
  this.addEventListener("error", resolve);
}
function loadOrFail(resolve, reject) {
  const name = this.name;
  this.addEventListener("load", () => resolve("loaded " + name));
  this.addEventListener("error", () => reject(new Error("failed " + name)));
}

export function image(name) {
  const listeners = {};
  return {
    name,
    addEventListener(type, listener) { (listeners[type] ??= []).push(listener); },
    fire(type) { for (const listener of listeners[type] ?? []) listener({ type }); },
  };
}

export function whenSettled(target) {
  return new Promise(waitForImageToLoad.bind(target));
}

export function whenLoaded(target) {
  return new Promise(loadOrFail.bind(target));
}
