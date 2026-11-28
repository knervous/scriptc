import { Scene, viaUntyped } from "asyncm";
export function run(): void {
  viaUntyped(new Scene(), "a").then((v) => console.log(v));
  new Scene()._loadAsync("b").then((v) => console.log(v));
}
