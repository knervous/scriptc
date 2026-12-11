import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { claimBuildFolder } from "./build-folder.js";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
function scratch(): string {
  const root = mkdtempSync(join(tmpdir(), "scriptw-build-folder-"));
  roots.push(root);
  return root;
}

test("every build of an app takes the same folder, emptied when it starts and removed when it ends", () => {
  const root = scratch();
  const first = claimBuildFolder("/apps/todo", "todo", root);
  expect(first.stable).toBe(true);
  writeFileSync(join(first.dir, "left-behind"), "x");
  first.release();
  expect(existsSync(first.dir)).toBe(false);
  // A build that died left its files: the next one starts empty, in the same place.
  mkdirSync(first.dir);
  writeFileSync(join(first.dir, "stale"), "x");
  const second = claimBuildFolder("/apps/todo", "todo", root);
  expect(second.dir).toBe(first.dir);
  expect(existsSync(join(second.dir, "stale"))).toBe(false);
  second.release();
  // Another app, or another executable name, has its own folder.
  const other = claimBuildFolder("/apps/notes", "todo", root);
  expect(other.dir).not.toBe(first.dir);
  other.release();
  expect(claimBuildFolder("/apps/todo", "todo2", root).dir).not.toBe(first.dir);
});

test("a build that starts while another holds the folder takes a fresh one", () => {
  const root = scratch();
  const held = claimBuildFolder("/apps/todo", "todo", root);
  const concurrent = claimBuildFolder("/apps/todo", "todo", root);
  expect(concurrent.stable).toBe(false);
  expect(concurrent.dir).not.toBe(held.dir);
  writeFileSync(join(held.dir, "mine"), "x");
  concurrent.release();
  // The holder's files are untouched by the other build.
  expect(existsSync(join(held.dir, "mine"))).toBe(true);
  held.release();
  expect(claimBuildFolder("/apps/todo", "todo", root).stable).toBe(true);
});

test("a folder whose holder has ended is taken over", () => {
  const root = scratch();
  const held = claimBuildFolder("/apps/todo", "todo", root);
  // The holder died without giving it back: no process has this pid.
  writeFileSync(`${held.dir}.lock/pid`, "999999999");
  const next = claimBuildFolder("/apps/todo", "todo", root);
  expect(next.stable).toBe(true);
  expect(next.dir).toBe(held.dir);
  next.release();
});
