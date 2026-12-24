// The first key or value of a Map made in untyped code, read straight off a new iterator (`map.keys().next().value`),
// as an LRU cache reads its oldest key: with entries, after a delete, and of an empty Map.
import { run } from "./untyped-map-first-key-helper.js";
run();
