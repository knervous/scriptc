export class Decoration {
  _brand: void = undefined;
  readonly line: number;
  readonly options: { color: string };
  constructor(line: number, options: { color: string }) { this.line = line; this.options = options; }
}
export interface Model { decorations(): Decoration[] }
