// the hover's parts: async iterables of a generic participant, rendered parts of a generic class
interface IDisposable { dispose(): void }
interface Part { readonly owner: Participant<Part>; readonly range: string; isValid(a: string): boolean }
interface RenderedPart<T extends Part> extends IDisposable { hoverPart: T; element: string }
interface RenderedParts<T extends Part> extends IDisposable { renderedHoverParts: RenderedPart<T>[] }
class Rendered<T extends Part> implements RenderedParts<T> {
  readonly renderedHoverParts: RenderedPart<T>[]; private readonly disposables?: IDisposable;
  constructor(renderedHoverParts: RenderedPart<T>[], disposables?: IDisposable) { this.renderedHoverParts = renderedHoverParts; this.disposables = disposables; }
  dispose() { for (const part of this.renderedHoverParts) part.dispose(); this.disposables?.dispose(); }
}
interface Participant<T extends Part = Part> {
  readonly ordinal: number;
  computeSync(anchor: string): T[];
  computeAsync?(anchor: string, token: { stop: boolean }): AsyncIterable<T>;
  createLoadingMessage?(anchor: string): T | null;
  render(hoverParts: T[]): RenderedParts<T>;
  accessible(part: T): string;
}
class Source { readonly from: string; constructor(from: string) { this.from = from; } }
class TextPart implements Part {
  readonly owner: Participant<TextPart>; readonly range: string; readonly contents: string[]; readonly ordinal: number; readonly source: Source | undefined;
  constructor(owner: Participant<TextPart>, range: string, contents: string[], ordinal: number, source: Source | undefined = undefined) { this.owner = owner; this.range = range; this.contents = contents; this.ordinal = ordinal; this.source = source; }
  isValid(a: string): boolean { return a === this.range; }
}
class MarkPart implements Part {
  readonly owner: Participant<MarkPart>; readonly range: string; readonly marker: { message: string; severity: number };
  constructor(owner: Participant<MarkPart>, range: string, marker: { message: string; severity: number }) { this.owner = owner; this.range = range; this.marker = marker; }
  isValid(a: string): boolean { return a === this.range; }
}
async function* results(list: string[], token: { stop: boolean }): AsyncIterable<{ hover: string; ordinal: number }> { let i = 0; for (const hover of list) { await null; if (token.stop) return; yield { hover, ordinal: i++ }; } }
class TextParticipant implements Participant<TextPart> {
  readonly ordinal = 3; private rendered: Rendered<TextPart> | undefined;
  computeSync(anchor: string): TextPart[] { return [new TextPart(this, anchor, ["sync"], 0)]; }
  computeAsync(anchor: string, token: { stop: boolean }): AsyncIterable<TextPart> { return this.hovers(["one", "", "two"], anchor, token); }
  private async *hovers(list: string[], anchor: string, token: { stop: boolean }): AsyncIterable<TextPart> {
    for await (const item of results(list, token)) if (item.hover) yield new TextPart(this, anchor, [item.hover], item.ordinal, new Source(item.hover));
  }
  createLoadingMessage(anchor: string): TextPart | null { return new TextPart(this, anchor, ["loading"], 2000); }
  render(hoverParts: TextPart[]): RenderedParts<TextPart> { return this.rendered = new Rendered(hoverParts.map((hoverPart) => ({ hoverPart, element: "<p>" + hoverPart.contents.join() + "</p>", dispose: () => console.log("gone", hoverPart.ordinal) }))); }
  accessible(part: TextPart): string { return part.contents[0] + part.ordinal + (part.source?.from ?? "-"); }
}
class MarkParticipant implements Participant<MarkPart> {
  readonly ordinal = 1;
  computeSync(anchor: string): MarkPart[] { return [new MarkPart(this, anchor, { message: "wrong", severity: 8 })]; }
  render(hoverParts: MarkPart[]): RenderedParts<MarkPart> {
    if (!hoverParts.length) return new Rendered([]);
    const rendered: RenderedPart<MarkPart>[] = [];
    hoverParts.forEach((hoverPart) => rendered.push({ hoverPart, element: hoverPart.marker.message, dispose: () => console.log("mark gone") }));
    return new Rendered(rendered, { dispose: () => console.log("all marks gone") });
  }
  accessible(part: MarkPart): string { return part.marker.message; }
}
const participants: Participant[] = [new MarkParticipant(), new TextParticipant()];
async function compute(anchor: string, token: { stop: boolean }): Promise<Part[]> {
  let parts: Part[] = [];
  for (const p of participants) parts = parts.concat(p.computeSync(anchor));
  for (const p of participants) if (p.computeAsync) for await (const item of p.computeAsync(anchor, token)) parts.push(item);
  return parts;
}
async function main(): Promise<void> {
  const parts = await compute("r1", { stop: false });
  const all: RenderedParts<Part>[] = [];
  for (const p of participants) { const own = parts.filter((x) => x.owner === p); if (own.length) all.push(p.render(own)); for (const x of own) console.log(p.ordinal, p.accessible(x), x.isValid("r1"), x instanceof TextPart); }
  for (const r of all) { console.log(r.renderedHoverParts.map((x) => x.element).join("|")); r.dispose(); }
  const loading = participants[1].createLoadingMessage?.("r2"); console.log(loading?.range, participants[0].createLoadingMessage?.("r2"));
}
main().then(() => console.log("done"));
export {};
