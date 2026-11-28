// A computed object-literal key evaluates with its literal: one that reads an import cycle member's const before its
// declaration ran throws Node's ReferenceError, even where the key's value is known from its type.
import { table } from "./cycle-computed-key-lib/table.ts";
console.log("main", Object.keys(table));
