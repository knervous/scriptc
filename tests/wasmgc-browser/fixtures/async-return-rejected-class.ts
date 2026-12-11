// `return Promise.reject(...)` in an async function that answers a class instance
class Model { readonly items: string[]; constructor(items: string[]) { this.items = items; } }
async function provide(items: string[], stop: boolean): Promise<Model> { await null; if (stop) return Promise.reject(new Error("stopped")); return new Model(items); }
provide(["a"], false).then((m) => console.log(m.items.join()));
provide([], true).catch((e) => console.log((e as Error).message));
export {};
