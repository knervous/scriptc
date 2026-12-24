// @native-only: the engine model keeps these values in its engine
// @known-defect(native,native-any,production): Object.seal of a typed list throws, Object.preventExtensions has no effect on one (untyped code can still add elements), a tuple's length cannot be written, and pop of a frozen empty list answers undefined
// Sealed and non-extensible typed lists in untyped code: elements can be written, not added; a sealed list keeps those it has.
const attempt = (run: () => unknown): string => { try { return String(run()); } catch (e) { return (e as Error).name; } };
const levels = (list: any, lock: (x: any) => any): string => [() => lock(list) === list, () => Object.isFrozen(list), () => Object.isSealed(list), () => Object.isExtensible(list), () => { list[0] = 9; return list[0]; },
  () => { list[list.length] = 9; return list.length; }, () => list.push(9), () => list.pop(), () => { list.length = 0; return list.length; }].map(attempt).join(" ");
const sealed: number[] = [1, 2], fixed: number[] = [1, 2], pair: [number, number] = [1, 2], none: number[] = [];
console.log(levels(sealed, Object.seal));
console.log(levels(fixed, Object.preventExtensions));
console.log(levels(pair, Object.preventExtensions));
console.log(levels(none, Object.freeze));
export {};
