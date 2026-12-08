// A list that a literal starts with numbers and that later takes whatever its caller has (js-number-list-other-kind.ts).
export function makeRow() {
  const row = [1, 2, 3];
  return { put(index, value) { row[index] = value; return row.join(" "); }, push(value) { row.push(value); return row.length; }, last() { return row[row.length - 1]; } };
}
