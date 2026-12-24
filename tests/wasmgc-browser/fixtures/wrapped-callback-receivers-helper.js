// Untyped functions that ask for their receiver, for typed slots.
export function scaled(n) { return this === undefined ? -n : this.k * 100 + n; }
export const makers = { of(k) { return { k, at: scaled }; } };
