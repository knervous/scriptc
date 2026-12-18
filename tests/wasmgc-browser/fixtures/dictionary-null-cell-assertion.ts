function nullCell(target: unknown): void {
  const record = target as Record<string, number | null>;
  console.log(record["cell"]! + 1, Math.abs(record["cell"]!), String(record["cell"]!));
}
nullCell({ cell: null });
