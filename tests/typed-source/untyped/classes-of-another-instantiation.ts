// `class MarkdownParts implements Parts<Markdown>`, answered by a `Participant<Markdown>` that is given for a `Participant<Part>`.
export {};
interface Part { readonly owner: Participant<Part>; text: string }
interface Parts<T extends Part> { parts: T[]; dispose(): string }
interface Participant<T extends Part = Part> { compute(): T[]; render(parts: T[]): Parts<T> }
class Rendered<T extends Part> implements Parts<T> { parts: T[]; constructor(parts: T[]) { this.parts = parts; } dispose(): string { return `rendered ${this.parts.length}`; } }
class Markdown implements Part { readonly owner: Participant<Markdown>; text: string; constructor(owner: Participant<Markdown>, text: string) { this.owner = owner; this.text = text; } }
class Marker implements Part { readonly owner: Participant<Marker>; text = "marker"; level = 8; constructor(owner: Participant<Marker>) { this.owner = owner; } }
class MarkdownParts implements Parts<Markdown> {
  parts: Markdown[];
  private readonly list: string[];
  constructor(parts: Markdown[]) { this.parts = parts; this.list = parts.map((part) => part.text); }
  dispose(): string { return `markdown ${this.list.join()}`; }
}
class MarkdownParticipant implements Participant<Markdown> {
  compute(): Markdown[] { return [new Markdown(this, "a"), new Markdown(this, "b")]; }
  render(parts: Markdown[]): Parts<Markdown> { return new MarkdownParts(parts); }
}
class MarkerParticipant implements Participant<Marker> {
  compute(): Marker[] { return [new Marker(this)]; }
  render(parts: Marker[]): Parts<Marker> { return parts.length > 0 ? new Rendered(parts) : new Rendered<Marker>([]); }
}
const participants: Participant[] = [];
function register(participant: Participant<any>): void { participants.push(participant); }
register(new MarkdownParticipant());
register(new MarkerParticipant());
function renderOne(all: Part[], participant: Participant<Part>): Parts<Part> {
  const own = all.filter((part) => part.owner === participant);
  return own.length === 0 ? new Rendered([]) : participant.render(own);
}
const all = participants.flatMap((participant) => participant.compute());
for (const participant of participants) console.log(renderOne(all, participant).dispose(), renderOne([], participant).dispose());

// One participant renders instances, the other literals of the interface.
interface Shown<T extends Part> { part: T; text: string; dispose(): string }
class ShownMarkdown implements Shown<Markdown> { part: Markdown; constructor(part: Markdown) { this.part = part; } get text(): string { return `md ${this.part.text}`; } dispose(): string { return "md gone"; } }
interface Shows<T extends Part = Part> { show(parts: Part[]): Shown<T>[] }
class ShowsMarkdown implements Shows<Markdown> { show(parts: Part[]): Shown<Markdown>[] { return parts.flatMap((part) => part instanceof Markdown ? [new ShownMarkdown(part)] : []); } }
class ShowsMarkers implements Shows<Marker> {
  show(parts: Part[]): Shown<Marker>[] {
    const shown: Shown<Marker>[] = [];
    for (const part of parts) if (part instanceof Marker) shown.push({ part, text: `level ${part.level}`, dispose: () => "marker gone" });
    return shown;
  }
}
const shows: Shows[] = [new ShowsMarkdown(), new ShowsMarkers()];
for (const one of shows) for (const shown of one.show(all)) console.log(shown.text, shown.part.text, shown.dispose());
