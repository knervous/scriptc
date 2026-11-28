import { probe } from "./probe.ts";
console.log("shapes body", probe());
export class Shape {
  static made = 0;
  static unit(): Shape {
    return new Shape("unit");
  }
  readonly name: string;
  constructor(name: string) {
    this.name = name;
    Shape.made++;
  }
  describe(): string {
    return `${this.name}#${Shape.made}`;
  }
}
export function makeShape(): Shape {
  return Shape.unit();
}
console.log("shapes after", probe());
