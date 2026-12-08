// @known-defect(native-any): a list read from a member of two record types is copied into a list of both, so a splice of it never reaches the list the records hold
// @known-defect-expect: stdout: true 2 a
// @native-any-only: the production recipe's lane
interface Detachable { gone?: boolean; owner?: Detachable[]; onEmpty?: () => void }
interface Shape { name: string; gone?: boolean; owner?: Shape[]; size: number }
interface Label { text: string; gone?: boolean; owner?: Label[]; onEmpty?: () => void }
const packets = new WeakMap<() => void, Detachable>();
const register = (dispose: () => void, packet: Detachable): (() => void) => { packets.set(dispose, packet); return dispose; };
function remove(dispose: () => void): boolean {
  const packet = packets.get(dispose);
  const owner = packet?.owner;
  if (!packet || !owner) return false;
  const index = owner.indexOf(packet);
  if (index >= 0) owner.splice(index, 1);
  packet.owner = undefined;
  if (owner.length === 0) packet.onEmpty?.();
  return index >= 0;
}
const shapes: Shape[] = [{ name: "a", size: 1 }, { name: "b", size: 2 }];
for (const shape of shapes) shape.owner = shapes;
const labels: Label[] = [{ text: "x" }];
for (const label of labels) label.owner = labels;
const first = register(() => {}, shapes[0]!), second = register(() => {}, labels[0]!);
console.log(remove(first), shapes.length, shapes[0]!.name);
console.log(remove(second), labels.length);
export {};
