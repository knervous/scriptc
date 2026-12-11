// A generator method that yields page elements, declared by its iterator type.
class Row<T> {
  private items: T[] = [];
  add(item: T): this { this.items.push(item); return this; }
  *[Symbol.iterator](): Iterator<T> { for (const item of this.items) yield item; }
}
const elements = new Row<HTMLElement>().add(document.createElement("b")).add(document.createElement("i"));
for (const element of elements) console.log(element.tagName);
console.log([...elements].length);
console.log([...new Row<number>().add(4).add(5)].join());
