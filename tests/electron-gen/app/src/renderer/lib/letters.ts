// The page's own module, imported through the page's tsconfig `paths` (`@page/*`), which the main process's config lacks.
export function topLetters(counts: Record<string, number>, n: number): string {
  return Object.entries(counts).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, n).map(([k, c]) => `${k}${c}`).join(" ");
}

// A label joined the way class-name helpers join theirs (clsx's ClassValue shape, whose `any` dictionary makes the rest
// array a page value): the surplus arguments arrive as the page's array, whose strings are kept.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Part = Part[] | Record<string, any> | string | number | boolean | null | undefined;
export function label(...parts: Part[]): string {
  const kept: string[] = [];
  for (const part of parts) if (typeof part === "string" && part !== "") kept.push(part);
  return kept.join(" ");
}
