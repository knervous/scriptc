// How an example tells the page what it measured (the page's stats panel listens; nothing happens without it).
type Reporter = (kind: string, ms: number) => void;

export function report(kind: string, ms: number): void {
  const reporter = (globalThis as unknown as { __scriptwReport?: Reporter }).__scriptwReport;
  if (reporter) reporter(kind, ms);
}
