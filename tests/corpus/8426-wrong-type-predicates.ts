// A type predicate that answers true for another type: the read it narrowed throws a TypeError the program can catch.
class Animal {
  name = "a";
  isDog(): this is Dog {
    return this.name === "a";
  }
}
class Dog extends Animal {
  bark(): string {
    return "woof " + this.name;
  }
}
class Cat extends Animal {}
type Value = string | number | { text: string };

const isDog = (a: Animal): a is Dog => a.name === "a";
function assertText(v: Value): asserts v is string {
  if (typeof v === "boolean") throw new Error("not text");
}
const isText = (tag: string, v: Value): v is string => tag !== "" && typeof v !== "boolean";

const show = (name: string, run: () => string | number): void => {
  try {
    console.log(name, run());
  } catch (e) {
    console.log(name, e instanceof TypeError);
  }
};

const animals: Animal[] = [new Cat(), new Dog()];
const values: Value[] = [5, "five", { text: "t" }];
const held: { value: Value } = { value: values[0]! };

for (const animal of animals) {
  show("class", () => (isDog(animal) ? animal.bark() : "no"));
  show("answer kept", () => {
    const ok = isDog(animal);
    return ok ? animal.bark() : "no";
  });
  show("this", () => (animal.isDog() ? animal.bark() : "no"));
  show("in a callback", () => (isDog(animal) ? [1].map(() => animal.bark()).join() : "no"));
}
for (const value of values) {
  show("union", () => (isText("t", value) ? value.toUpperCase() : "no"));
  show("assertion", () => {
    assertText(value);
    return value.toUpperCase();
  });
}
show("field", () => (isText("t", held.value) ? held.value.toUpperCase() : "no"));
show("filter", () => values.filter((v) => isText("t", v)).map((v) => (v as string).toUpperCase()).join());
show("filter, written", () => values.filter((v): v is string => v !== "").map((v) => v.toUpperCase()).join());
show("find", () => (values.find((v) => isText("t", v)) as string).toUpperCase());
show("every", () => (animals.every(isDog) ? animals.map((a) => a.bark()).join() : "no"));
console.log("went on");
