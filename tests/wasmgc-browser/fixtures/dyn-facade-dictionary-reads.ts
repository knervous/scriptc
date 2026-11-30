// @native-only: engine dyn passes page objects, not compiled ones, to the page
// Page code reads compiled object literals the way a dictionary conversion does (every member, present or absent):
// absent members read undefined through Object.prototype, the prototype is the page's Object.prototype, `in` agrees,
// and a member added to Object.prototype later is seen; nested and repeated reads agree.
const h: any = globalThis;
const view: any = { format: "rgba8unorm", dimension: "2d", mipLevelCount: 1 };
console.log(h.auditDictionary(view));
console.log(h.auditDictionary({ label: "pass", usage: 3 }));
const nested: any = { colorAttachments: [{ view, loadOp: "clear" }], label: "frame" };
console.log(h.auditDictionary(nested.colorAttachments[0]), h.auditDictionary(nested));
for (let i = 0; i < 3; i++) console.log(h.auditDictionary({ baseMipLevel: i, aspect: i % 2 ? "all" : undefined }));
