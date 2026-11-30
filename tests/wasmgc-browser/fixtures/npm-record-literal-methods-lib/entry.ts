import { more, probe } from "reclit";
export function run(): void {
  console.log(probe({ x: 10, w: 40 }, 4));
  console.log(probe({ x: 90, w: 2 }, 4));
  console.log(probe({ x: 60, w: 60 }, 4));
  console.log(more({ x: 10, w: 40 }));
  console.log(more({ x: 0, w: 3 }));
}
