// `getCommand(id: string): Command { return (this.commands[id] || null); }`: null for a name that isn't there.
export {};
abstract class Command { readonly id: string; constructor(id: string) { this.id = id; } abstract run(by: string): string }
class Undo extends Command { run(by: string): string { return `undo by ${by}`; } }
class Redo extends Command { run(by: string): string { return `redo by ${by}`; } }
class Registry {
  private readonly commands: { [id: string]: Command } = Object.create(null);
  add(command: Command): void { this.commands[command.id] = command; }
  get(id: string): Command { return (this.commands[id] || null); }
}
const registry = new Registry();
registry.add(new Undo("undo"));
registry.add(new Redo("redo"));
function getCommand(id: string): Command { return registry.get(id); }
function trigger(id: string): string {
  const command = getCommand(id);
  if (command) return command.run("key");
  return `no ${id} ${command === null}`;
}
console.log(trigger("undo"), trigger("redo"), trigger("cut"), getCommand("x") === null, getCommand("undo").id, registry.get("y") ? 1 : 2);
try { getCommand("z").run("me"); } catch (error) { console.log(error instanceof TypeError); }
