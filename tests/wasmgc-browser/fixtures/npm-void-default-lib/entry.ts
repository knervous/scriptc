import { Engine, withPlugin } from "voiddefault";
export function run(): void {
  try {
    new Engine(1);
  } catch (e) {
    console.log("threw", (e as Error).message);
  }
  console.log(withPlugin("given").pluginName());
}
