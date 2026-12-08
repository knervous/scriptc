// A literal with a key known at run time beside fixed ones is a dictionary.
const sent: string[] = [];
const save = (table: string, row: Record<string, unknown>): void => { sent.push(`${table} ${JSON.stringify(row)} ${Object.keys(row).join()}`); };
function write(table: string, key: string, id: string, look: object): void {
  const row = { [key]: id, look_json: JSON.stringify(look), notes: "editor" };
  save(table, row);
  console.log(row.notes, row[key], Object.keys(row).length, row["look_json"]);
  row.notes = "changed";
  console.log(row.notes, JSON.stringify(row));
}
write("looks", "ability", "fire", { scale: 2 });
write("looks", "notes", "lost", {});
const counts = (name: string, n: number) => ({ total: 1, [name]: n, [`${name}-2`]: n * 2 });
console.log(JSON.stringify(counts("a", 3)), counts("total", 5).total);
console.log(sent.join("\n"));
