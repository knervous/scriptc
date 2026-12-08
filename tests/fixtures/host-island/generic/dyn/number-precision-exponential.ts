// Number.prototype.toPrecision and toExponential with a digits argument, on typed numbers (the native host lowers those
// to the dynamic method call on the primitive) and on untyped ones. The argument is converted as JavaScript converts it,
// an undefined one is the default form, and a non-finite receiver prints as it is before the range check.
const tenDigits = (value: number): string => `<${value.toPrecision(10)}>`;
const values = [0.5, -0, 3, 1e-7, 123456789012, -2.5, 0.000123456];
console.log(values.map(tenDigits).join(" "));
console.log(values.map((v) => v.toPrecision(3)).join(" "));
console.log(values.map((v) => v.toExponential(2)).join(" "));
console.log(values.map((v) => v.toExponential()).join(" "));
const x: any = 1234.5678;
console.log(x.toPrecision(6), x.toPrecision(), x.toExponential(1), x.toExponential(), x.toPrecision("3"), x.toExponential(2.9));
const special: number[] = [NaN, Infinity, -Infinity];
console.log(special.map((v) => `${v.toPrecision(3)} ${v.toExponential(2)} ${v.toPrecision(200)}`).join(" | "));
for (const attempt of [() => (1).toPrecision(0), () => x.toPrecision(101), () => (2).toExponential(-1), () => x.toExponential(101)]) {
  try {
    console.log(attempt());
  } catch (error) {
    console.log((error as Error).name, (error as Error).message);
  }
}
