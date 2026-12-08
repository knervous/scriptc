// @window 400x300
/// <reference path="./lib/gpu-stream.d.ts" />
// The twin of gpu-canvas-paint-order with nothing painted after the canvas touching it (the magenta box beside it, not
// over it), the canvas 1:1 on whole pixels: a window may composite the canvas over the document instead of the
// document painting it in place, and the pixels must be the same either way (the harness runs it both ways). The
// page's WebGPU canvas (scriptc:gpu-stream, bgra8unorm, premultiplied alpha) at (60, 50) 200x120 CSS px, its drawing
// buffer the same, cleared to rgb(30, 60, 220), with a half red block (premultiplied 128,0,0,128) at canvas (0..40,
// 0..50) over the green box below it, a quarter cyan block (0,64,64,64) at (0..40, 70..120) over the page and a
// transparent block at (120..200, 0..30); the green box at (20, 20) 120x80 before it, the magenta box at (280, 130)
// 60x60 after it, the page rgb(230, 230, 230) (the body 300px tall: page-damage-root-background).
//
// @pixel 160,110 30,60,220,255 canvas only
// @pixel 120,70 30,60,220,255 opaque canvas over the box below it
// @pixel 80,70 128,80,0,255 half red canvas over the box below it
// @pixel 30,30 0,160,0,255 the box below, outside the canvas
// @pixel 80,145 172,236,236,255 quarter cyan canvas over the page
// @pixel 220,60 230,230,230,255 transparent canvas over the page
// @pixel 230,150 30,60,220,255 canvas where the twin's box above covers it
// @pixel 300,150 200,0,200,255 the box after the canvas, beside it
// @pixel 270,150 230,230,230,255 the page between the canvas and the box after it
// @pixel 60,110 30,60,220,255 the canvas's first column
// @pixel 59,110 230,230,230,255 just left of the canvas
// @pixel 259,110 30,60,220,255 the canvas's last column
// @pixel 260,110 230,230,230,255 just right of the canvas
// @pixel 150,50 30,60,220,255 the canvas's first row
// @pixel 150,49 230,230,230,255 just above the canvas
// @pixel 150,169 30,60,220,255 the canvas's last row
// @pixel 150,170 230,230,230,255 just below the canvas
// @pixel 60,50 128,80,0,255 the canvas's top left pixel (half red over green)
// @pixel 259,169 30,60,220,255 the canvas's bottom right pixel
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

// Opcodes and constants of the format (gpu-stream-format op, tables, TICKET_*).
const CREATE_BUFFER = 1, WRITE_BUFFER = 2, SUBMIT = 12, WORK_DONE = 14, CREATE_VIEW = 19, BEGIN_RENDER_PASS = 25;
const END_RENDER_PASS = 34, COPY_BUFFER_TO_TEXTURE = 38, CONFIGURE_SURFACE = 41, ACQUIRE_SURFACE_TEXTURE = 42, PRESENT = 43;
const COPY_SRC = 0x4, COPY_DST = 0x8;
const TEXTURE_COPY_DST = 0x2, RENDER_ATTACHMENT = 0x10;
const BGRA8UNORM = 22, PREMULTIPLIED = 1, LOAD_CLEAR = 1, STORE_STORE = 0;
const TICKET_PENDING = 1;
const ROW = 512;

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
const staging = new Uint8Array(ROW * 50 * 3 + 256);
let stagingBytes = 0;
let nextId = 0;
let nextTicket = 0;

function cmd(op: number, args: number[]): void {
  words[count++] = op;
  words[count++] = args.length;
  for (const a of args) words[count++] = a;
}
/** Little-endian u32 words into the staging bytes: [offset, length]. */
function stageWords(values: number[]): number[] {
  const at = stagingBytes;
  for (const v of values) {
    staging[stagingBytes++] = v & 0xff;
    staging[stagingBytes++] = (v >>> 8) & 0xff;
    staging[stagingBytes++] = (v >>> 16) & 0xff;
    staging[stagingBytes++] = (v >>> 24) & 0xff;
  }
  return [at, values.length * 4];
}
/** The bits of a 32-bit float. */
function f32(v: number): number {
  return new Uint32Array(new Float32Array([v]).buffer)[0]!;
}
function id(): number {
  return ++nextId;
}
function takeTicket(): number {
  const t = nextTicket++;
  const slot = (TICKETS_AT + t * 16) >>> 2;
  tableWords[slot + 1] = 0;
  tableWords[slot + 2] = 0;
  tableWords[slot + 3] = 0;
  tableWords[slot] = TICKET_PENDING;
  return t;
}
function box(css: string): HTMLElement {
  const div = document.createElement("div");
  div.style.cssText = css;
  document.body.appendChild(div);
  return div;
}
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/** A block of the canvas filled with one premultiplied BGRA pixel: staged rows of ROW bytes, copied into the surface
 *  texture after the clear (in the same encoder, so in order). */
function block(texture: number, x: number, y: number, w: number, h: number, bgra: number[]): void {
  const buffer = id();
  cmd(CREATE_BUFFER, [buffer, ROW * h, COPY_SRC | COPY_DST]);
  const at = stagingBytes;
  for (let row = 0; row < h; row++) {
    for (let col = 0; col < ROW / 4; col++) {
      for (let c = 0; c < 4; c++) staging[stagingBytes++] = col < w ? bgra[c]! : 0;
    }
  }
  cmd(WRITE_BUFFER, [buffer, 0, at, ROW * h]);
  cmd(COPY_BUFFER_TO_TEXTURE, [buffer, 0, ROW, h, texture, 0, x, y, 0, 0, w, h, 1]);
}

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.cssText = "margin:0;height:300px;background:rgb(230,230,230)";
  box("position:absolute;left:20px;top:20px;width:120px;height:80px;background:rgb(0,160,0)");
  const canvas = document.createElement("canvas");
  canvas.width = 200;
  canvas.height = 120;
  canvas.style.cssText = "position:absolute;left:60px;top:50px;width:200px;height:120px";
  document.body.appendChild(canvas);
  box("position:absolute;left:280px;top:130px;width:60px;height:60px;background:rgb(200,0,200)");

  const ok = await attach(canvas, tables.subarray(LAYOUT_AT, LAYOUT_AT + 32));
  console.log("attach", ok);
  if (!ok) return;

  cmd(CONFIGURE_SURFACE, stageWords([BGRA8UNORM, PREMULTIPLIED, RENDER_ATTACHMENT | TEXTURE_COPY_DST, 0]));
  const texture = id();
  cmd(ACQUIRE_SURFACE_TEXTURE, [texture]);
  const view = id();
  cmd(CREATE_VIEW, [view, texture, 0, 0, 0, 0, 0, 0, 0]);
  cmd(BEGIN_RENDER_PASS, stageWords([1, view, 0, LOAD_CLEAR, STORE_STORE, f32(30 / 255), f32(60 / 255), f32(220 / 255), f32(1), 0]));
  cmd(END_RENDER_PASS, []);
  block(texture, 0, 0, 40, 50, [0, 0, 128, 128]);
  block(texture, 0, 70, 40, 50, [64, 64, 0, 64]);
  block(texture, 120, 0, 80, 30, [0, 0, 0, 0]);
  cmd(SUBMIT, []);
  cmd(PRESENT, []);
  const done = takeTicket();
  cmd(WORK_DONE, [done]);
  flush(new Uint8Array(words.buffer), count, staging, stagingBytes);
  console.log("frame", await ticket(done));
  // The frame shown: a few refreshes after it ran, so the window's frame at the close holds it.
  for (let i = 0; i < 4; i++) await frame();
  console.log("lost", tableWords[LOST_AT >>> 2]);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
