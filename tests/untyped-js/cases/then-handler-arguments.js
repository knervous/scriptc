// @ts-nocheck
"use strict";
// A then handler that reads `arguments` (in strict code its function takes the arguments as a hidden parameter) is
// called with the settled value as one argument, as JavaScript calls it: it was called with the value alone in the
// hidden parameter's place, which the compiler refused as an internal error (test262 Promise/prototype/then).
Promise.resolve(1).then(function (arg) { console.log("fulfilled", arguments.length, arg, this === undefined); });
Promise.reject(new Error("no")).then(function () { console.log("never"); }, function (reason) {
  console.log("rejected", arguments.length, reason.message);
});
Promise.resolve("v").then(function () { return arguments.length; }).then((n) => console.log("result", n));
