// `record[key] op= value` where the key's type names number fields of the record.
type Kind = "wood" | "gold";
interface Player { readonly resources: Record<Kind, number>; readonly name: string }
const player: Player = { resources: { wood: 1, gold: 10 }, name: "p" };
class Match {
  readonly #left: Record<"a" | "b", number> = { a: 3, b: 4 };
  readonly stats: Record<"a" | "b", { hits: number; misses: number; label: string }> = { a: { hits: 0, misses: 0, label: "A" }, b: { hits: 0, misses: 0, label: "B" } };
  tick(id: "a" | "b", key: "hits" | "misses"): number {
    this.#left[id] -= 1;
    this.stats[id][key] += 2;
    return this.#left[id];
  }
}
let asked = 0;
function kind(): Kind { asked++; return asked % 2 === 1 ? "wood" : "gold"; }
player.resources[kind()] += 5;
player.resources[kind()] *= 3;
const now = (player.resources[kind()] -= 0.5);
console.log(player.resources.wood, player.resources.gold, now, asked);
const match = new Match();
console.log(match.tick("a", "hits"), match.tick("b", "misses"), match.tick("b", "misses"), match.stats.a.hits, match.stats.b.misses, match.stats.b.label);
const bits: Record<Kind, number> = { wood: 6, gold: 1 };
for (const k of ["wood", "gold"] as const) bits[k] |= 8;
bits.wood **= 2;
console.log(bits.wood, bits.gold);
