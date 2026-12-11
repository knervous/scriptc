interface Window {
  egen: { score(text: string): Promise<number>; letters(text: string): Promise<Record<string, number>>; words(text: string): Promise<string[]>; ticks(): void; versions: string };
  smokeReady?: boolean;
  smoke(): Promise<{ shown: string; versions: string; ua: string; answer: string; popup: boolean; styled: string; untyped: string; schema: string; handled: string; location: string; navigated: string; stored: string; copied: string; reflected: string; helped: string }>;
}
