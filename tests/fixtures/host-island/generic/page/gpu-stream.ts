/// <reference path="./lib/gpu-stream.d.ts" />
// A page program's WebGPU stream on the host (scriptc:gpu-stream), written by the stream format alone (gpu-stream-format):
// tables the program holds (tickets, limits, the lost word, the layout), a compute pass that doubles four words and adds
// seven, an error scope and a mapped read, each completing into its ticket in the program's own arrays.
import { addressOf, attach, flush, ticket } from "scriptc:gpu-stream";

const TICKETS = 8;
const LIMITS = 64;
const MESSAGE_BYTES = 256;
const TICKETS_AT = 0;
const LIMITS_AT = TICKETS_AT + TICKETS * 16;
const LOST_AT = LIMITS_AT + LIMITS * 8;
const MESSAGE_AT = LOST_AT + 8;
const LAYOUT_AT = MESSAGE_AT + MESSAGE_BYTES;
const TABLES_BYTES = LAYOUT_AT + 32;

// Opcodes and constants of the format (gpu-stream-format op, TICKET_*).
const CREATE_BUFFER = 1, WRITE_BUFFER = 2, CREATE_SHADER = 3, CREATE_COMPUTE_PIPELINE = 4, CREATE_BIND_GROUP = 5;
const BEGIN_COMPUTE = 6, SET_PIPELINE = 7, SET_BIND_GROUP = 8, DISPATCH = 9, END_COMPUTE = 10, COPY_BUFFER = 11;
const SUBMIT = 12, MAP_READ = 13, PUSH_ERROR_SCOPE = 15, POP_ERROR_SCOPE = 16;
const MAP_READ_USAGE = 0x1, COPY_SRC = 0x4, COPY_DST = 0x8, STORAGE = 0x80;
const TICKET_PENDING = 1;

const tables = new Uint8Array(TABLES_BYTES);
const tableWords = new Uint32Array(tables.buffer);
const base = addressOf(tables);
const layout = LAYOUT_AT >>> 2;
tableWords[layout] = base + TICKETS_AT;
tableWords[layout + 1] = TICKETS;
tableWords[layout + 2] = base + LIMITS_AT;
tableWords[layout + 3] = LIMITS;
tableWords[layout + 4] = base + LOST_AT;
tableWords[layout + 5] = base + MESSAGE_AT;
tableWords[layout + 6] = MESSAGE_BYTES;
tableWords[layout + 7] = 0;

const words = new Uint32Array(256);
let count = 0;
const staging = new Uint8Array(4096);
let stagingBytes = 0;
let nextId = 0;
let nextTicket = 0;

function cmd(op: number, args: number[]): void {
  words[count++] = op;
  words[count++] = args.length;
  for (const a of args) words[count++] = a;
}
function stage(bytes: number[]): number[] {
  const at = stagingBytes;
  for (const b of bytes) staging[stagingBytes++] = b;
  stagingBytes = (stagingBytes + 3) & ~3;
  return [at, bytes.length];
}
function ascii(text: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < text.length; i++) out.push(text.charCodeAt(i));
  return out;
}
function id(): number {
  return ++nextId;
}
function takeTicket(data: Uint8Array | null): number {
  const t = nextTicket++;
  const slot = (TICKETS_AT + t * 16) >>> 2;
  tableWords[slot + 1] = 0;
  tableWords[slot + 2] = data === null ? 0 : addressOf(data);
  tableWords[slot + 3] = data === null ? 0 : data.length;
  tableWords[slot] = TICKET_PENDING;
  return t;
}

const SHADER = `@group(0) @binding(0) var<storage, read_write> data: array<u32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
    if (id.x < arrayLength(&data)) { data[id.x] = data[id.x] * 2u + 7u; }
}`;

async function main(): Promise<void> {
  const canvas = document.createElement("canvas");
  document.body.appendChild(canvas);
  const ok = await attach(canvas, tables.subarray(LAYOUT_AT, LAYOUT_AT + 32));
  console.log("attach", ok);
  if (!ok) return;
  const limits = new Float64Array(tables.buffer, LIMITS_AT, LIMITS);
  console.log("limit", limits[0]! > 0);

  const data = id();
  cmd(CREATE_BUFFER, [data, 16, STORAGE | COPY_SRC | COPY_DST]);
  const readback = id();
  cmd(CREATE_BUFFER, [readback, 16, MAP_READ_USAGE | COPY_DST]);
  cmd(WRITE_BUFFER, [data, 0, ...stage([1, 0, 0, 0, 2, 0, 0, 0, 3, 0, 0, 0, 4, 0, 0, 0])]);
  const shader = id();
  cmd(CREATE_SHADER, [shader, ...stage(ascii(SHADER))]);
  const pipeline = id();
  cmd(CREATE_COMPUTE_PIPELINE, [pipeline, shader, ...stage(ascii("main"))]);
  const group = id();
  cmd(CREATE_BIND_GROUP, [group, pipeline, 0, 1, 0, data, 0, 0]);
  cmd(PUSH_ERROR_SCOPE, [0]);
  cmd(BEGIN_COMPUTE, []);
  cmd(SET_PIPELINE, [pipeline]);
  cmd(SET_BIND_GROUP, [0, group]);
  cmd(DISPATCH, [1, 1, 1]);
  cmd(END_COMPUTE, []);
  cmd(COPY_BUFFER, [data, 0, readback, 0, 16]);
  cmd(SUBMIT, []);
  const scope = takeTicket(new Uint8Array(MESSAGE_BYTES));
  cmd(POP_ERROR_SCOPE, [scope]);
  const result = new Uint8Array(16);
  const read = takeTicket(result);
  cmd(MAP_READ, [read, readback, 0, 16]);
  flush(new Uint8Array(words.buffer), count, staging, stagingBytes);

  const statuses = await Promise.all([ticket(scope), ticket(read)]);
  console.log("tickets", statuses[0], statuses[1]);
  const values = new Uint32Array(result.buffer);
  console.log("values", values[0], values[1], values[2], values[3]);
  console.log("state", tableWords[(TICKETS_AT + read * 16) >>> 2], "lost", tableWords[LOST_AT >>> 2]);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
