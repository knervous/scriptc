// An overloaded function that goes somewhere as a value, with a parameter only one overload has.
export const { getById, has } = (function () {
  const all = new Map<number, { n: number }>([[1, { n: 10 }]]), main = { n: 1 };
  function getById(id: number): { n: number } | undefined;
  function getById(id: number | undefined, fallback: true): { n: number };
  function getById(id: number | undefined, fallback?: boolean): { n: number } | undefined {
    return (typeof id === "number" ? all.get(id) : undefined) ?? (fallback ? main : undefined);
  }
  return { getById, has(id: number): boolean { return all.has(id); } };
})();
console.log(getById(1)!.n, getById(2), getById(undefined, true).n, has(1));
const list = [getById];
console.log(list[0]!(7, true).n, list[0]!(7));
