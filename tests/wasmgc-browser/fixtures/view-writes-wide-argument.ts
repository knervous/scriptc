// @known-defect(native-any): a value seen as another type is copied, so a function's push to its (number | string)[] argument is lost
// @known-defect-expect: stdout: length 1
// @native-any-only: the production recipe's lane
const numbers: number[] = [1];
const add = (list: (number | string)[]): void => { list.push(2); };
add(numbers);
console.log("length", numbers.length);
export {};
