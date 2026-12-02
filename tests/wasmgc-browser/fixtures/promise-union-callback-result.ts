// @known-defect(engine): a promise of a union value under the engine model settles a value the engine does not read back as the compiled one ("value from JavaScript is not the expected compiled object"), as in promise-string-union-await
// A callback answering one of two promises of different value types (a UI renderer's runtime: `release: options =>
// options?.freeze ? this.freezeOwnership(id, lease) : this.disable()`, `Promise<Status> | Promise<void>`): one promise
// of either value. Same output as Node.
interface Status { mode: string; frames: number }
class Runtime {
  async disable(): Promise<void> { console.log("disabled"); }
  async freeze(id: string): Promise<Status> { return { mode: `frozen:${id}`, frames: 3 }; }
  lease(id: string) {
    return { release: (options?: { freeze?: boolean }) => (options?.freeze ? this.freeze(id) : this.disable()) };
  }
}
async function main() {
  const lease = new Runtime().lease("a");
  const frozen = await lease.release({ freeze: true });
  console.log(frozen ? `${frozen.mode} ${frozen.frames}` : "none");
  const plain = await lease.release();
  console.log(plain === undefined ? "undefined" : "value");
}
main();
