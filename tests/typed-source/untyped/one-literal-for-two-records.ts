// A literal that fits both records of a union was made as one of them, and a type guard narrows to the other.
export {};
class MenuId { readonly id: string; constructor(id: string) { this.id = id; } }
interface Delegate { getAnchor(): number; getActions(): string[]; onHide?(cancelled: boolean): void; auto?: boolean }
type MenuDelegate = Omit<Delegate, 'getActions'> & { menuId?: MenuId; options?: string; getActions?: () => string[] };
const M = (() => {
  function is(thing: Delegate | MenuDelegate): thing is MenuDelegate { return thing && (thing as MenuDelegate).menuId instanceof MenuId; }
  function transform(delegate: Delegate | MenuDelegate): Delegate {
    if (!is(delegate)) { return delegate as Delegate; }
    const { menuId, options } = delegate;
    return { ...delegate, getActions: () => [...(delegate.getActions?.() ?? []), menuId!.id + options] };
  }
  return { is, transform };
})();
class Service { show(delegate: Delegate | MenuDelegate): string { const d = M.transform(delegate); const r = d.getActions().join() + d.getAnchor() + d.auto; d.onHide?.(true); return r; } }
const s = new Service(); let hidden = 0;
console.log(s.show({ getAnchor: () => 1, getActions: () => ['a', 'b'], onHide: c => { hidden++; } }), hidden);
console.log(s.show({ getAnchor: () => 2, menuId: new MenuId('m'), options: 'o', auto: true }));
console.log(s.show({ getAnchor: () => 3, menuId: new MenuId('n'), getActions: () => ['c'], onHide: () => { hidden++; } }), hidden);
