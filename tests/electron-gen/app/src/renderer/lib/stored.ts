// IndexedDB as apps use it: a version change that makes stores and an index, generated and given keys, reads by key, by
// range and by index, cursors both ways, an error the page handles, an abort that undoes its writes, and the data there
// when the database is opened again.
interface Note { id?: number; tags: string[]; text: string }

const finished = (request: IDBRequest): Promise<string> => new Promise((done) => {
  request.onsuccess = () => done(JSON.stringify(request.result) ?? "undefined");
  request.onerror = (event) => { event.preventDefault(); event.stopPropagation(); done(request.error!.name); };
});
const over = (tx: IDBTransaction): Promise<string> => new Promise((done) => {
  tx.oncomplete = () => done("complete");
  tx.addEventListener("abort", () => done("abort"));
});

function open(name: string, version: number | undefined, upgrade: (db: IDBDatabase, from: number) => void): Promise<IDBDatabase> {
  return new Promise((done, fail) => {
    const request = indexedDB.open(name, version);
    request.onupgradeneeded = (event) => upgrade(request.result, event.oldVersion);
    request.onsuccess = () => done(request.result);
    request.onerror = () => fail(new Error(request.error!.name));
  });
}

function walk(request: IDBRequest<IDBCursorWithValue | null>): Promise<string> {
  const seen: string[] = [];
  return new Promise((done) => {
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor === null) return done(seen.join(""));
      seen.push(`${String(cursor.key)}${String(cursor.primaryKey)}${(cursor.value as Note).text}`);
      cursor.continue();
    };
  });
}

export async function stored(): Promise<string> {
  const out: string[] = [];
  let db = await open("egen notes", 2, (made, from) => {
    const notes = made.createObjectStore("notes", { keyPath: "id", autoIncrement: true });
    notes.createIndex("tag", "tags", { multiEntry: true });
    made.createObjectStore("kv");
    out.push(`${from}`);
  });
  out.push(`${db.version}`, `${db.objectStoreNames.item(0)}+${db.objectStoreNames[1]}`, `${db.objectStoreNames.contains("kv")}`);

  const write = db.transaction(["notes", "kv"], "readwrite");
  const written = over(write);
  const notes = write.objectStore("notes");
  const texts: Note[] = [{ tags: ["a", "b"], text: "one" }, { tags: ["b"], text: "two" }, { id: 7, tags: [], text: "seven" }, { tags: ["a"], text: "eight" }];
  for (const note of texts) out.push(await finished(notes.add(note)));
  out.push(await finished(notes.add({ id: 7, tags: [], text: "again" })));
  out.push(await finished(write.objectStore("kv").put({ path: "/x", bytes: [1, 2], none: null }, "root")));
  out.push(await written);

  const read = db.transaction(["notes", "kv"]);
  const all = read.objectStore("notes");
  out.push(await finished(read.objectStore("kv").get("root")), await finished(read.objectStore("kv").get("missing")));
  out.push(await finished(all.count()), await finished(all.getAllKeys(IDBKeyRange.bound(1, 7, true))), await finished(all.index("tag").getAllKeys("b")));
  out.push(await walk(all.openCursor(IDBKeyRange.lowerBound(2))), await walk(all.index("tag").openCursor(null, "prev")), await walk(all.index("tag").openCursor(null, "prevunique")));

  const undone = db.transaction("notes", "readwrite");
  const aborted = over(undone);
  out.push(await finished(undone.objectStore("notes").clear()));
  undone.abort();
  out.push(await aborted);
  db.close();

  db = await open("egen notes", undefined, () => out.push("upgraded"));
  out.push(await finished(db.transaction("notes").objectStore("notes").getAllKeys()));
  out.push(await open("egen notes", 1, () => undefined).then(() => "opened", (error: Error) => error.message));
  db.onversionchange = () => db.close();
  out.push(await finished(indexedDB.deleteDatabase("egen notes")));
  return out.join(" ");
}
