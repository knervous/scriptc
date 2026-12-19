// The untyped half of js-object-call-string-methods: `Object(x)` and string methods on parameters nothing types.
export function asObject(value) { return Object(value) === value ? value : { value }; }
export function srgb(format) { return format.endsWith("-srgb") ? format : `${format}-srgb`; }
export function words(text) { return text.trim().split(/\s+/).filter((w) => w.length > 0).map((w) => w.toUpperCase()).join("|"); }
