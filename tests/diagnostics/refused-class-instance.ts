// An instance of a class the compiler refuses: spreading it is refused too (it crashed the compiler).
class Point extends Intl.PluralRules { y = 2; }
function copy(q: Point): { y: number } { return { ...q }; }
console.log(copy(new Point()).y);
