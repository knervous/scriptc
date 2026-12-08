// A handler passed by name to `.catch`, with a `.finally` after it, where nothing reads the result.
const log: string[] = [];
const fail = (error: unknown): void => { log.push(error instanceof Error ? `failed ${error.message}` : `failed ${String(error)}`); };
async function save(ok: boolean): Promise<void> { if (!ok) throw new Error("refused"); log.push("saved"); }
async function load(ok: boolean): Promise<{ id: number }> { if (!ok) throw new Error("missing"); return { id: 1 }; }

const turns = async (): Promise<void> => { for (let i = 0; i < 16; i++) await Promise.resolve(); };
void save(true).catch(fail).finally(() => { log.push("done 1"); });
await turns();
void save(false).catch(fail).finally(() => { log.push("done 2"); });
await turns();
load(false).then((row) => { log.push(`row ${row.id}`); }).catch(fail).finally(() => { log.push("done 3"); });
await turns();
load(true).then((row) => { log.push(`row ${row.id}`); }).catch(fail).finally(() => { log.push("done 4"); }).finally(() => { log.push("last"); });
await turns();
void save(false).catch(fail);
await turns();
console.log(log.join("\n"));
