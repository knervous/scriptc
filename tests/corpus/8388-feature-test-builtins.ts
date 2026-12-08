// `"name" in <standard constructor or namespace>`: a feature test for what the language's library has.
console.log("isArray" in Array, "nope" in Array, "max" in Math, "nope" in Math, "assign" in Object, "prototype" in Error);
console.log("toString" in Error, "bind" in Promise, "bind" in Math, "stringify" in JSON, "withResolver" in Promise);
const clz = "clz32" in Math ? Math.clz32(1) : -1;
console.log(clz);
