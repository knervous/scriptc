// `===` and `!==` between regex values typed code holds: the same regex is itself, two regexes with one source are not.
// @known-defect(engine, native, native-any): === on two regex-typed values is not compiled
// @known-defect-expect: compile: does not support === on regex
const a = /k/g, b = /k/g;
const held = [a];
console.log(a === a, a === b, held[0] === a, a !== b);
