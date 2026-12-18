// @native-only: hidden properties on compiled records are native dyn's (engine dyn keeps the defineProperty fence)
// A record given a non-enumerable toJSON by Object.defineProperty, serialized through a root that may be undefined: an
// index-signature read (a missing key reads undefined) and a function typed to return `T | undefined`. The page's
// JSON.stringify serializes such a root, so the record's page form carries the hidden toJSON as the record does.
interface Tile { id: string; cells: number[] }
const tag = <T extends object>(value: T, summary: object): T => {
  Object.defineProperty(value, "toJSON", { value: () => summary, enumerable: false });
  return value;
};
const tiles: Record<string, Tile> = {};
tiles.north = tag({ id: "north", cells: [1, 2, 3] }, { id: "north", size: 3 });
tiles.south = { id: "south", cells: [4] };
const maybe = (k: string): Tile | undefined => tiles[k];
console.log(JSON.stringify(tiles["north"]), JSON.stringify(tiles["south"]), JSON.stringify(tiles["west"]));
console.log(JSON.stringify(maybe("north")), JSON.stringify(maybe("east")), JSON.stringify(tiles.north));
console.log(Object.keys(tiles["north"]!).join(","), JSON.stringify({ all: tiles }));
