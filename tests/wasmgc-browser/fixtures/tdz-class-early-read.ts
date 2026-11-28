// A class named by code that runs before its declaration is a ReferenceError in Node: the class's initialization flag checks the
// construction, which works once the class statement ran.
function makeWidget(): object {
  return new Widget();
}
try {
  console.log(typeof makeWidget());
} catch (e) {
  console.log((e as Error).name);
}
class Widget {
  tag = "w";
}
console.log(typeof makeWidget());
