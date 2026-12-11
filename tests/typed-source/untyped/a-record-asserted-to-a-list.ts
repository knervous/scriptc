// A record asserted to a list, for an old format that no longer comes.
interface State { readonly focus: Iterable<string>; readonly expanded: Record<string, 1 | 0>; readonly scrollTop: number }
class ViewState implements State {
  readonly focus: Set<string>; readonly expanded: Record<string, 1 | 0>; readonly scrollTop: number;
  static lift(state: State): ViewState { return state instanceof ViewState ? state : new ViewState(state); }
  static empty(scrollTop = 0): ViewState { return new ViewState({ focus: [], expanded: Object.create(null), scrollTop }); }
  protected constructor(state: State) {
    this.focus = new Set(state.focus);
    if (state.expanded instanceof Array) { this.expanded = Object.create(null); for (const id of state.expanded as string[]) this.expanded[id] = 1; }
    else this.expanded = state.expanded;
    this.scrollTop = state.scrollTop;
  }
  toJSON(): State { return { focus: Array.from(this.focus), expanded: this.expanded, scrollTop: this.scrollTop }; }
}
const a = ViewState.lift({ focus: ["x"], expanded: { p: 1 }, scrollTop: 3 });
const b = ViewState.lift({ focus: new Set(["y"]), expanded: { r: 1, s: 0 }, scrollTop: 4 });
console.log(JSON.stringify(a), JSON.stringify(b), JSON.stringify(ViewState.empty()), ViewState.lift(a) === a);
export {};
