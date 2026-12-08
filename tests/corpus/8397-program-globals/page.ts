export class Pen { colour = "#000"; fillText(text: string, x: number): void { console.log(text, x, this.colour); } }
export class Canvas {
  width = 300;
  readonly pen = new Pen();
  getContext(kind: "2d"): Pen | null { return kind === "2d" ? this.pen : null; }
}
class Page { createElement(_name: "canvas"): Canvas { return new Canvas(); } }
declare global {
  type DrawnCanvas = Canvas;
  var drawingPage: Page;
  var late: string | undefined;
  var visits: number;
}
console.log(typeof drawingPage, typeof late, typeof visits);
globalThis.drawingPage = new Page();
globalThis.visits = 1;
