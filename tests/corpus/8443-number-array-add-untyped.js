// A number array's element with an untyped right side.
const parsed = JSON.parse('{"n":5,"text":"6","none":null}');
const numbers = [1, 2, 3];
numbers[0] += parsed.n;
numbers[1] += parsed.none;
numbers[2] -= parsed.text;
console.log(numbers.join(), (numbers[0] *= parsed.text), (numbers[0] += parsed.missing), numbers.join());
