export class Emitter<T> {
  private readonly list: ((e: T) => void)[] = [];
  on(f: (e: T) => void): void { this.list.push(f); }
  fire(e: T): void { for (const f of this.list) f(e); }
}
