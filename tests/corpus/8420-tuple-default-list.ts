// A tuple that may be missing, with a list for its default, passed where a list is only read.
interface Settings { tint?: [number, number, number]; range?: readonly [number, number] }
const hex = ([r, g, b]: readonly number[]): string => `${r ?? 0}-${g ?? 0}-${b ?? 0}`;
const total = (values: readonly number[]): number => values.reduce((sum, v) => sum + v, 0) / values.length;
let made = 0;
const fallback = (): number[] => { made++; return [1, 1, 1, 1]; };
const show = (settings: Settings): void => {
  console.log(hex(settings.tint ?? [1, 2, 3]), total(settings.tint ?? fallback()), total(settings.range ?? [8]));
  const all: readonly number[] = settings.tint ?? [];
  console.log(all.length, all.join());
};
show({ tint: [4, 5, 6], range: [2, 4] });
show({});
console.log(made);
