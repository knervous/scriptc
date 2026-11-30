// @native-any-only: the Blob part crossing (page-array-buffer-adopted's lane)
// @options: {"experimentalPageBuffersStayPage": true}
// A page ArrayBuffer (a fetch body) bound in typed code, written through a view, then handed back to the page.
async function main(): Promise<void> {
  const buffer = await new Response(new Uint8Array([10, 20, 30, 40])).arrayBuffer();
  const view = new Uint8Array(buffer, 1, 2);
  view[0] = 99;
  console.log(new Uint8Array(buffer)[1], view.buffer === buffer);
  const back = new Uint8Array(await new Blob([buffer]).arrayBuffer());
  console.log(Array.from(back).join(","));
}
void main();
