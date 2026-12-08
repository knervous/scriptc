import type { Zone } from "./zone.ts";
import { type View, World } from "./world.ts";
console.log("game.ts must not run");
export class Game {
  #secret = 1;
  zone: Zone | null = null;
  world: World;
  view: View | null = null;
  title = "game";
  count = 0;
  listeners: Array<(text: string) => void> = [];
  constructor(world: World) { this.world = world; }
  get busy(): boolean { return this.#secret > 1; }
  greet(name: string): string { return `${this.title} greets ${name}`; }
  start(): void { this.zone?.load("x"); }
}
