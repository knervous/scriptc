// @ts-nocheck
// A method or accessor taken as a value is named by its key, as JS names it: an object literal's methods and accessors, and
// the static methods and accessors of a class whose statics live on the class object.
const o = { foo() { return 1; }, get bar() { return 2; }, set bar(v) {}, "q x"() {} };
const d = Object.getOwnPropertyDescriptor(o, "bar");
console.log(o.foo.name, d.get.name, d.set.name, o["q x"].name);
class Live { static get tag() { return "t"; } static greet() { return "g"; } }
console.log(Live.greet.name, Object.getOwnPropertyDescriptor(Live, "tag").get.name, Live.greet.length);
