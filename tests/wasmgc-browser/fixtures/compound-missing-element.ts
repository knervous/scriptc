// += and -= on a variable given a list element that isn't there: undefined, as in JavaScript.
const sizes = [1, 2], names = ["a"];
for (let i = 1; i < 3; i++) {
  let size = sizes[i], name = names[i];
  size -= 1;
  name += "!";
  console.log(size, name);
}
let total = 0;
const grown = [1];
grown.length = 3;
for (let n of grown) { n *= 2; total += n; }
console.log(total);
