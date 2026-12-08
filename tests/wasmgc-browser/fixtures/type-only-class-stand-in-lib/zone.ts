import type { Game } from "./game.ts";
export class Zone {
  game: Game | null = null;
  readonly name = "zone";
  load(id: string): number { return id.length; }
  static key<T>(value: T): T { return value; }
}
