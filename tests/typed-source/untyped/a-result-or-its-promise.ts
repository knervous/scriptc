// `Promise.resolve(provider.provideHover(at))` with a value, null, a promise or a rejection.
export {};
type Result<T> = T | undefined | null | Thenable<T | undefined | null>;
interface Thenable<T> extends PromiseLike<T> { }
interface Hover { contents: string[]; range?: { a: number } }
interface HoverProvider<THover = Hover> { provideHover(at: number): Result<THover> }
class One implements HoverProvider { provideHover(at: number): Result<Hover> { return at > 1 ? { contents: ['one' + at] } : null; } }
class Two implements HoverProvider { async provideHover(at: number): Promise<Hover | undefined> { if (at === 3) { throw new Error('three'); } return at > 2 ? { contents: ['two' + at], range: { a: 1 } } : undefined; } }
function onError(e: unknown): undefined { console.log('error', (e as Error).message); return undefined; }
class Res { readonly provider: HoverProvider; readonly hover: Hover; readonly ordinal: number; constructor(provider: HoverProvider, hover: Hover, ordinal: number) { this.provider = provider; this.hover = hover; this.ordinal = ordinal; } }
async function execute(provider: HoverProvider, ordinal: number, at: number): Promise<Res | undefined> {
  const result = await Promise.resolve(provider.provideHover(at)).catch(onError);
  if (!result || !result.contents) { return undefined; }
  return new Res(provider, result, ordinal);
}
const providers: HoverProvider[] = [new One(), new Two(), { provideHover: at => ({ contents: ['lit' + at] }) }, { provideHover: at => Promise.resolve(at > 3 ? { contents: ['p'] } : null) }];
(async () => { for (const at of [1, 2, 3, 4]) { console.log(at, (await Promise.all(providers.map((p, i) => execute(p, i, at)))).map(r => r ? r.ordinal + r.hover.contents.join() : '-').join(' ')); } })();
