// A walk over a union of nodes that grows its own work list, with a compound discriminant test before the single ones.
type Tone = "plain" | "loud";
interface Size { readonly unit: string; readonly factor?: number }
type Block =
  | { readonly kind: "text"; readonly size: Size; readonly tone?: Tone }
  | { readonly kind: "link"; readonly size: Size; readonly tone?: Tone; readonly href: string }
  | { readonly kind: "rule" }
  | { readonly kind: "image"; readonly size: Size }
  | { readonly kind: "list"; readonly start: number; readonly items: readonly Block[] }
  | { readonly kind: "fold"; readonly title: string; readonly body?: readonly Block[] };

/** The first tone set on a text or a link, breadth first, and how many blocks were looked at. */
function firstTone(page: readonly Block[]): string {
  const queue = [...page];
  let seen = 0;
  while (seen < queue.length) {
    const block = queue[seen++]!;
    if ((block.kind === "text" || block.kind === "link") && block.tone) return `${block.tone} after ${seen}`;
    if (block.kind === "list") queue.push(...block.items);
    if (block.kind === "fold") queue.push(...(block.body ?? []));
  }
  return page.some((block) => block.kind === "image") ? "image only" : "none";
}
const size: Size = { unit: "em", factor: 2 };
console.log(firstTone([{ kind: "text", size }, { kind: "rule" }]));
console.log(firstTone([{ kind: "list", start: 3, items: [{ kind: "link", size, tone: "loud", href: "#a" }] }]));
console.log(firstTone([{ kind: "rule" }, { kind: "image", size }]));
console.log(firstTone([{ kind: "fold", title: "x" }, { kind: "fold", title: "y", body: [{ kind: "list", start: 1, items: [{ kind: "text", size, tone: "plain" }] }] }]));
console.log(firstTone([]));
