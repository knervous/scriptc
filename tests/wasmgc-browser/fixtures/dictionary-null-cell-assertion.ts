// @known-defect(engine,native,native-any): a non-null assertion on a `number | null` dictionary cell that holds null traps ("null is not representable in the target union"); JavaScript's `!` does nothing at run time, so the arithmetic sees null (ToNumber 0)
// @known-defect-expect: run: exit:1 null is not representable in the target union
function nullCell(target: unknown): void {
  const record = target as Record<string, number | null>;
  console.log(record["cell"]! + 1, Math.abs(record["cell"]!), String(record["cell"]!));
}
nullCell({ cell: null });
