// A two-module import cycle: ping's body runs after pong's, so pong's
// top level reads ping's let and const before their declarations ran
// (ReferenceError), its hoisted function works, and live bindings show
// every later update.
import { ping, hits, bump } from "./ping.ts";
console.log("main", ping(2), hits);
bump();
console.log("after bump", hits);
