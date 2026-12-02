export function run(out) {
  out(`${new AbortController() instanceof AbortController} ${new URL("http://a/") instanceof URL} ${new TextDecoder() instanceof TextDecoder} ${new TextEncoder() instanceof TextEncoder}`);
}
