// Required by cjs-wrapper-typeof.js: what typeof answers for the module wrapper's bindings in a CommonJS module.
console.log("in a CommonJS module:", typeof require, typeof module, typeof exports, typeof __filename, typeof __dirname);
console.log("UMD's test:", typeof exports === "object" && typeof module !== "undefined" ? "CommonJS" : "global");
module.exports = 1;
