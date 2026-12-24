// A sum whose range alone proves it an integer, over a product whose does not, under a bitwise operator: the compiler
// asked for the sum's own value while computing it, without end.
function low(a: number, w: number): number { for (let i = a; i < w; i++) { } return (a * 1 - 1 + 1) & 255; }
function word(a: number, b: number, w: number): number { for (let i = a; i < w; i++) { for (let j = b; j <= b * 2; j++) { } } return (a * 1 - 1 + 1) | 0; }
console.log(low(1, Number("3")), low(300, Number("3")), word(1, 2, Number("3")), word(-4, 2, Number("3")), word(2 ** 31 - 1, 2, 0));
