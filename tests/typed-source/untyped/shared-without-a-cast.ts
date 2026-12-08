// The only typed code that takes the list and the object is called from untyped code: no cast in the program asks for them.
class Keeper {
  list: number[] = []; at: { x: number } = { x: 0 };
  keep(l: number[], at: { x: number }): void { this.list = l; this.at = at; }
  add(): number { this.list.push(this.at.x); return this.list.length; }
}
const keeper: any = new Keeper(), list: any = [1, 2], at: any = { x: 3 };
keeper.keep(list, at);
at.x = 5;
console.log(keeper.add(), list.length, list[2], keeper.list === list, keeper.at === at);
