// @native-only: engine dyn cannot marshal the class values the helper's reflection reads
// JavaScript class instances list their own keys (Object.keys, JSON, entries, for-in, getOwnPropertyNames) in the
// order JavaScript defines them: declared fields in declaration order whatever order the constructor assigns them,
// a declared field never assigned (present, undefined), fields only the constructor creates after the declared ones,
// a field a base constructor creates through an overridden method before the subclass's fields are defined (its
// position kept, its value reset), an enumerable defineProperty of a declared field, #private fields (not keys),
// an expando on one of two instances, and a deleted field written again (last).
import { names, run } from "./dyn-class-field-definition-order-helper.js";
const list: any = names;
for (let i = 0; i < list.length; i++) console.log(run(list[i]));
