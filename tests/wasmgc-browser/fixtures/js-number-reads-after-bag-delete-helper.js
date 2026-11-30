// A property added to a class instance and deleted again: from then on a read of a class field asks whether the
// instance has the name as an own property.
export function expandoDeleted(o) { o.note = "x"; delete o.note; }
