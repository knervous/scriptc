// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import { readFile, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
const globalHeader = "!<arch>\n";
const memberHeaderSize = 60;

function replaceField(bytes, offset, width, value) {
  bytes.write(value.padEnd(width, " "), offset, width, "ascii");
}

/** The names of a BSD (Apple) archive's symbol table member, 32- and 64-bit. */
const SYMBOL_TABLES = new Map([
  ["__.SYMDEF", 4],
  ["__.SYMDEF SORTED", 4],
  ["__.SYMDEF_64", 8],
  ["__.SYMDEF_64 SORTED", 8],
]);

function readWord(bytes, offset, width) {
  return width === 4 ? bytes.readUInt32LE(offset) : Number(bytes.readBigUInt64LE(offset));
}

/** Apple's ranlib leaves the bytes of its symbol table after the last
 * symbol's name uninitialized (the string table's padding and the member's),
 * so an archive of the same objects differs from one build to the next.
 * Nothing reads them: zero them. `start` and `end` bound the member's data,
 * after a BSD long name. A table this does not recognize is left as it is. */
function zeroSymbolTablePadding(bytes, start, end, width) {
  if (end - start < 2 * width) return;
  const entriesBytes = readWord(bytes, start, width);
  const stringsAt = start + width + entriesBytes + width;
  if (entriesBytes % (2 * width) !== 0 || stringsAt > end) return;
  const stringsBytes = readWord(bytes, stringsAt - width, width);
  const stringsEnd = stringsAt + stringsBytes;
  if (stringsEnd > end) return;
  let used = stringsAt;
  for (let entry = start + width; entry < start + width + entriesBytes; entry += 2 * width) {
    const name = stringsAt + readWord(bytes, entry, width);
    if (name >= stringsEnd) return;
    const terminator = bytes.indexOf(0, name);
    if (terminator === -1 || terminator >= stringsEnd) return;
    used = Math.max(used, terminator + 1);
  }
  bytes.fill(0, used, end);
}

async function normalizeMetadata(output) {
  const bytes = await readFile(output);
  if (bytes.subarray(0, globalHeader.length).toString("ascii") !== globalHeader)
    throw new Error(`archiver produced an invalid archive: ${output}`);
  let offset = globalHeader.length;
  while (offset < bytes.length) {
    const end = offset + memberHeaderSize;
    if (end > bytes.length || bytes.subarray(offset + 58, end).toString("ascii") !== "`\n")
      throw new Error(`archiver produced a malformed member header: ${output}`);
    const size = Number(
      bytes
        .subarray(offset + 48, offset + 58)
        .toString("ascii")
        .trim(),
    );
    if (!Number.isSafeInteger(size) || size < 0 || end + size > bytes.length)
      throw new Error(`archiver produced an invalid member size: ${output}`);
    const nameField = bytes.subarray(offset, offset + 16).toString("ascii").trimEnd();
    const longName = /^#1\/(\d+)$/.exec(nameField);
    const nameBytes = longName === null ? 0 : Number(longName[1]);
    if (nameBytes <= size) {
      const name =
        longName === null
          ? nameField.replace(/\/$/, "")
          : bytes.subarray(end, end + nameBytes).toString("ascii").replace(/\0+$/, "");
      const width = SYMBOL_TABLES.get(name);
      if (width !== undefined) zeroSymbolTablePadding(bytes, end + nameBytes, end + size, width);
    }
    replaceField(bytes, offset + 16, 12, "0");
    replaceField(bytes, offset + 28, 6, "0");
    replaceField(bytes, offset + 34, 6, "0");
    replaceField(bytes, offset + 40, 8, "100644");
    offset = end + size + (size % 2);
  }
  if (offset !== bytes.length) throw new Error(`archiver produced a truncated archive: ${output}`);
  await writeFile(output, bytes);
}

/** Normalize an archive's variable bytes in place (exported for tests). */
export const normalizeArchive = normalizeMetadata;

export async function createDeterministicArchive(archiver, output, objects, args = []) {
  await run(archiver, [...args, "rcs", output, ...objects], {
    env: { ...process.env, ZERO_AR_DATE: "1" },
  });
  await normalizeMetadata(output);
}
