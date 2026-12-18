// @known-defect(native-any): a value seen as another type is copied, so a write through a cast of an interface value to a type with an optional field would be lost; since the front-end rebase (upstream's assertedOnlyMemberWrite) the compiler refuses the write instead of losing it
// @known-defect-expect: compile: a copy of the 'Context' value the assertion views as
// @native-any-only: the production recipe's lane
interface Context { update(): void }
interface Scene extends Context { version: number; name: string }
const make = (name: string): Scene => ({ name, version: 0, update() {} });
const scene = make("a");
const contexts: Context[] = [scene];
for (const context of contexts) {
  const versioned = context as { version?: number };
  if (versioned.version !== undefined) versioned.version++;
}
console.log("version", scene.version);
export {};
