// @native-only: the engine model does not adopt a page promise read from a typed record's field
// Two record types name a field alike and type it as promises of different payloads. Each page object's promise is
// adopted and its payload checked by its own record's type: the shared page reader (SCRIPTC_WASMGC_NO_SHARED_PAGE_PATHS=1
// pastes each read in place) is one per exact type, though all compiled promises share one struct.
const page: any = globalThis;
const fromPage = (text: string): any => page.eval(`(${text})`);
interface Counted { ready: Promise<number>; }
interface Named { ready: Promise<string>; }
interface Listed { ready: Promise<number[]>; }
const counted: Counted = fromPage("{ ready: Promise.resolve(3) }");
const named: Named = fromPage("{ ready: Promise.resolve('three') }");
const listed: Listed = fromPage("{ ready: Promise.resolve([1, 2, 3]) }");
async function main(): Promise<void> {
  console.log((await counted.ready) + 1, `${await named.ready}!`, (await listed.ready).length);
}
void main();
