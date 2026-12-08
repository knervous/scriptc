// @known-defect(native-any): one declared type is stored in two layouts, so the record a field was given is not === to the binding it came from
// @known-defect-expect: stdout: another drag
// @native-any-only: the production recipe's lane
interface Box { left: number; width: number }
interface Handle extends Box { id: string; label: string; stick: boolean }
interface Drag { readonly id: string; moved: boolean; readonly base: { left: number; width: number } }
class State { drag: Drag | null = null; letGo: (() => string) | null = null }
const state = new State();
const shrink = (box: Box): Box => ({ left: box.left / 2, width: box.width });
const handles: Handle[] = [{ id: "a", label: "A", left: 4, width: 2, stick: true }, { id: "b", label: "B", left: 4, width: 2, stick: false }];
const buttons = handles.map((handle) => ({ down: () => {
  const drag: Drag = { id: handle.id, moved: false, base: handle.stick ? handle : shrink(handle) };
  state.drag = drag;
  state.letGo = () => (state.drag !== drag ? "another drag" : "put back");
} }));
for (const button of buttons) { button.down(); console.log(state.letGo?.()); }
export {};
