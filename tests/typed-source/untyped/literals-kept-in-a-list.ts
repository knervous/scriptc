// `const e = { event, listener: null }` pushed into a list of a wider type, given to methods that write to it, and looked for again.
export {};
interface Disposable { dispose(): void }
interface Hook { event: () => Disposable; listener: Disposable | null }
class Multi {
  private readonly events: { event: () => Disposable; listener: Disposable | null }[] = [];
  live = 0;
  add(event: () => Disposable): () => void {
    const e = { event: event, listener: null };
    this.events.push(e);
    this.hook(e);
    return () => {
      this.unhook(e);
      const idx = this.events.indexOf(e);
      this.events.splice(idx, 1);
      console.log('idx', idx, this.events.length);
    };
  }
  private hook(e: Hook): void { e.listener = e.event(); this.live++; }
  private unhook(e: Hook): void { if (e.listener) { e.listener.dispose(); this.live--; } e.listener = null; }
}
const m = new Multi();
const made = (name: string) => () => ({ dispose: () => console.log('gone', name) });
const a = m.add(made('a')), b = m.add(made('b')), c = m.add(made('c'));
b(); a(); console.log(m.live); c(); console.log(m.live);
interface Toggle { readonly title: string; readonly on: boolean; readonly border: string | undefined; readonly width?: number }
class Button { readonly text: string; constructor(toggle: Toggle) { this.text = `${toggle.title} ${toggle.on} ${toggle.border} ${toggle.width}`; } }
function button(): string {
  const styles = { border: "red" }, size = { width: 2 };
  return new Button({ title: "case", on: true, ...styles, ...size }).text + " " + new Button({ title: "word", on: false, ...styles }).text;
}
console.log(button());
