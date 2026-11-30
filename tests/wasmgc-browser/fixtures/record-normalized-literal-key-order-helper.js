// Untyped readers of records that crossed from compiled code (compiled as JavaScript).
export function keysOf(o) { return Object.keys(o).join(","); }
export function entriesOf(o) { return JSON.stringify(Object.entries(o)); }
