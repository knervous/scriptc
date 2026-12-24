// @native-only: the engine model keeps these values in its engine
// @known-defect(native,native-any,production): an array that untyped code made is copied when it is written into a typed list of lists, so the list holds another array
// An untyped array written into a typed list of lists is the same array afterwards.
const rows: number[][] = [[1], [2]];
const write = (list: any): void => { const row: any = [9]; list[1] = row; row.push(10); console.log(list[1] === row, list[1].length); };
write(rows);
console.log(rows[1]!.length);
export {};
