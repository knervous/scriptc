// an element that can be missing, held as one of several classes, narrowed to a subclass of one of them
interface Command { run(): string }
class Replace implements Command { text: string; constructor(text: string) { this.text = text; } run(): string { return "replace " + this.text; } }
class Typed extends Replace { open: string | null = null; close(c: string): void { this.open = c; } override run(): string { return "typed " + this.text; } }
class Quote extends Typed { override run(): string { return "quote " + this.text; } }
class Move implements Command { run(): string { return "move"; } }
function opened(commands: Array<Command | null>): string {
  const out: string[] = [];
  for (let i = 0; i < commands.length; i++) {
    const command = commands[i];
    if (command instanceof Typed && command.open) { out.push(command.open + command.text); out.push(command.run()); }
  }
  return out.join();
}
const typed = new Typed("a"), quote = new Quote("q");
typed.close("("); quote.close("'");
console.log(opened([new Move(), null, typed, new Replace("r"), new Typed("none"), quote]));
export {};
