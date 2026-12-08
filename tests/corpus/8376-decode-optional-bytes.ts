// TextDecoder.decode's input is optional: undefined decodes as no bytes. A position destructured from an awaited
// Promise.all is typed `Uint8Array | undefined` (an array position may sit past the end), and an optional field holds
// the same union; both decode, the stored decoder and a fresh one alike.
async function bytesOf(text: string): Promise<Uint8Array> {
  return new TextEncoder().encode(text);
}

interface Packet {
  readonly name: string;
  readonly body?: Uint8Array;
}

const decoder = new TextDecoder();

function show(packet: Packet): string {
  return `${packet.name}=[${decoder.decode(packet.body)}] [${new TextDecoder().decode(packet.body)}]`;
}

async function main(): Promise<void> {
  const [first, second] = await Promise.all([bytesOf("alpha"), bytesOf("beta")]);
  console.log(new TextDecoder().decode(first), decoder.decode(second));
  const pending: Promise<Uint8Array>[] = [bytesOf("one")];
  const [only, past] = await Promise.all(pending);
  console.log(JSON.stringify(new TextDecoder().decode(only)), JSON.stringify(new TextDecoder().decode(past)), JSON.stringify(decoder.decode(past)));
  console.log(show({ name: "full", body: await bytesOf("payload") }));
  console.log(show({ name: "empty" }));
}

void main();
