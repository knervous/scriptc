// `normalize(data.lines)`: a list of a wider record type, whose records the method writes to.
export {};
interface Point { ignore: boolean; offset: number }
interface Line { ignore: boolean; text: string; offset: number; length: number }
interface Data { supported: true; remove: boolean; lines: Line[] }
class Command {
  static gather(): Data { const lines: Line[] = []; for (let i = 0; i < 3; i++) { lines[i] = { ignore: false, text: '//', offset: i * 2, length: 2 }; } return { supported: true, remove: false, lines }; }
  static normalize(lines: Point[], from: number): void { let min = 9; for (const l of lines) { if (!l.ignore) { min = Math.min(min, l.offset + from); } } for (const l of lines) { l.offset = min; } }
  static show(lines: Line[]): string { return lines.map(l => l.offset + l.text).join(); }
}
const data = Command.gather();
Command.normalize(data.lines, 1);
console.log(Command.show(data.lines));
// The narrower record by itself, from untyped code.
const outside: any = [{ ignore: false, offset: 4 }, { ignore: true, offset: 6 }];
(Command.normalize as any)(outside, 0);
console.log(JSON.stringify(outside));
