// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import { resolve } from "node:path";
import type { SourceFile } from "./ast-types.js";
import { Ts7Api } from "./api.js";
import type { Ts7FileSystem } from "./rpc-filesystem.js";
import { tsgoPath } from "./session-path.js";
import { checkerBackend } from "./checker-backend.js";

export type Ts7SourceKind = "js" | "jsx" | "ts" | "tsx";
export type Ts7SourceApiFactory = (options: { cwd: string; fs: Ts7FileSystem }) => Ts7Api;

/** The source text, in UTF-16 code units, one parser server parses before a
 * new server replaces it. tsc-ts keeps the syntax trees it builds for the
 * life of its process, so a server that parses many files grows with them; a
 * new one starts empty. Results are detached ASTs and outlive the server that
 * made them.
 *
 * 1 MB since 12-18 (256 KB before): a server grows by about 24 MB per MB it
 * parses, and each replacement starts a lifetime supervisor (a Node process of
 * about 45 MB, rpc-process.ts) that lingers up to its 250 ms poll after the
 * close. At 256 KB those lingering supervisors cost more memory than the
 * smaller servers saved (about 108 MB across the parser's processes against 77
 * MB at 1 MB, parsing Babylon Lite), and a large app's WasmGC module replaced its
 * server 41 times (11 at 1 MB), 1.7 s of its frontend load. */
const SERVER_SOURCE_BUDGET = 1024 * 1024;

/** The same for tsgo, which frees the trees of a snapshot it released: one server parsed the 9.9 MB of Babylon Lite and
 * three.js and stayed at 32 MB (45 MB at its peak), while each replacement costs a spawn, about 90 ms. */
const TSGO_SOURCE_BUDGET = 64 * 1024 * 1024;

/** How much one snapshot of parseAhead parses: files, and source text in UTF-16 code units. */
const AHEAD_FILES = 128;
const AHEAD_SOURCE = 512 * 1024;

/** Source text, in UTF-16 code units, whose parse results one parser
 * retains. A build asks the parser about the same files over and over (every
 * npm-static rung and island round re-reads the same package sources, and one
 * read is rewritten several ways), so a hit answers a parse that already
 * happened. Parsing a source is a pure function of its path and text, and the
 * result is a detached, immutable AST. The bound keeps the retained trees —
 * roughly ten times their text — small next to a compile's heap. */
const PARSED_SOURCE_BUDGET = 32 * 1024 * 1024;

/** A source parseAhead is asked to have ready: what parse would be given. */
export interface Ts7SourceInput {
  fileName: string;
  source: string;
  kind: Ts7SourceKind;
}

interface ParsedSource {
  source: string;
  file: SourceFile;
}

/** A syntax-only session with a closed, in-memory filesystem. Parsing a
 * source string never reads imports, project configuration, or libraries
 * from disk. The returned AST owns its wire data and outlives the session.
 * Only one project and the inputs of one request are retained between requests,
 * and the parse cache answers the sources this parser already parsed. */
export class Ts7SourceParser {
  private api: Ts7Api;
  private readonly createApi: Ts7SourceApiFactory;
  private parsedSource = 0;
  private readonly files = new Map<string, string>();
  private readonly configPath: string;
  private previousPath: string | undefined;
  /** The input paths the server's project holds. */
  private servedPaths: readonly string[] = [];
  private previousText: string | undefined;
  private previousFile: SourceFile | undefined;
  private closed = false;
  private readonly cwd: string;
  /** Results by path and exact source text, oldest first. */
  private readonly parsed = new Map<string, ParsedSource[]>();
  /** One path per retained result, in the order the results were retained.
   * A path parsed again appears once per retained result, so the head of
   * this queue names the path of the oldest retained result. */
  private readonly retentionOrder: string[] = [];
  private retainedSource = 0;

  constructor(
    createApi: Ts7SourceApiFactory,
    cwd = process.cwd(),
    private readonly sourceBudget = checkerBackend() === "tsgo" ? TSGO_SOURCE_BUDGET : SERVER_SOURCE_BUDGET,
    private readonly parsedSourceBudget = PARSED_SOURCE_BUDGET,
  ) {
    this.cwd = resolve(cwd);
    this.configPath = tsgoPath(resolve(this.cwd, "__scriptc-source-parser.tsconfig.json"));
    this.createApi = createApi;
    this.api = this.connect();
  }

  private connect(): Ts7Api {
    // Called as a plain function: the instance is not its receiver.
    const createApi = this.createApi;
    return createApi({
      cwd: this.cwd,
      fs: {
        readFile: (path) => this.files.get(tsgoPath(path)) ?? null,
        fileExists: (path) => this.files.has(tsgoPath(path)),
        // The server resolves a file's imports even under `noResolve`, asking for each candidate and each package.json
        // above it, to find none of them here. Where a directory does not exist it asks nothing further, and it opens the
        // files its project names without asking for their directories.
        directoryExists: () => false,
        realpath: (path) => path,
        getAccessibleEntries: () => ({ files: [], directories: [] }),
      },
    });
  }

  /** The path the server parses `fileName` under. */
  private pathOf(fileName: string, kind: Ts7SourceKind): string {
    // The native parser selects its grammar from the extension. Preserve a
    // matching source name, including declaration and module suffixes.
    const extensionMatches =
      kind === "ts"
        ? /\.(?:[cm]?ts)$/.test(fileName)
        : kind === "js"
          ? /\.(?:[cm]?js)$/.test(fileName)
          : fileName.endsWith("." + kind);
    const path = tsgoPath(resolve(this.cwd, extensionMatches ? fileName : fileName + "." + kind));
    if (path === this.configPath)
      throw new Error("source path conflicts with the parser configuration");
    return path;
  }

  /** Parses sources the caller is about to ask for, many in one snapshot instead of one in each, so that their parse
   * calls answer from the retained results. Each file is parsed on its own (`noResolve`), so its tree is the one parse
   * would make. A source parse asks for with another text is parsed then, as before; one that cannot be parsed fails
   * there too. */
  parseAhead(inputs: readonly Ts7SourceInput[]): void {
    if (this.closed) throw new Error("TypeScript source parser is closed");
    let batch = new Map<string, string>();
    let size = 0;
    const flush = (): void => {
      if (batch.size === 0) return;
      const sources = batch;
      batch = new Map();
      size = 0;
      try {
        for (const [path, file] of this.load(sources)) this.retain(path, sources.get(path)!, file);
      } catch {
        // parse() asks for each of them itself, and reports what it meets.
      }
    };
    for (const { fileName, source, kind } of inputs) {
      const path = this.pathOf(fileName, kind);
      if (batch.has(path) || this.retained(path, source) !== undefined) continue;
      if (batch.size >= AHEAD_FILES || size + source.length > AHEAD_SOURCE) flush();
      batch.set(path, source);
      size += source.length;
    }
    // One file alone gains nothing here.
    if (batch.size > 1) flush();
  }

  parse(fileName: string, source: string, kind: Ts7SourceKind): SourceFile {
    if (this.closed) throw new Error("TypeScript source parser is closed");
    const path = this.pathOf(fileName, kind);
    if (
      path === this.previousPath &&
      source === this.previousText &&
      this.previousFile !== undefined
    )
      return this.previousFile;
    const retained = this.retained(path, source);
    if (retained !== undefined) return retained;
    const file = this.load(new Map([[path, source]])).get(path);
    if (file === undefined) throw new Error(`could not parse source file ${fileName}`);
    this.previousPath = path;
    this.previousText = source;
    this.previousFile = file;
    this.retain(path, source, file);
    return file;
  }

  /** The syntax trees of `sources` (text by path), parsed in one snapshot. */
  private load(sources: ReadonlyMap<string, string>): Map<string, SourceFile> {
    let served = this.servedPaths;
    if (this.parsedSource >= this.sourceBudget) {
      this.api.close();
      this.api = this.connect();
      this.parsedSource = 0;
      served = [];
    }
    const paths = [...sources.keys()];
    this.files.clear();
    for (const [path, source] of sources) {
      this.parsedSource += source.length;
      this.files.set(path, source);
    }
    this.files.set(
      this.configPath,
      JSON.stringify({
        compilerOptions: {
          target: "esnext",
          module: "esnext",
          jsx: "preserve",
          allowJs: true,
          noResolve: true,
          noLib: true,
          types: [],
          noEmit: true,
        },
        files: paths,
        include: [],
      }),
    );
    const held = new Set(served);
    this.servedPaths = paths;
    // Invalidate the bounded project instead of retaining every source path
    // ever parsed. A previous result remains a detached, immutable AST.
    const snapshot = this.api.updateSnapshot({
      openProjects: [this.configPath],
      fileChanges: {
        changed: [this.configPath, ...paths],
        created: paths.filter((path) => !held.has(path)),
        deleted: served.filter((path) => !sources.has(path)),
      },
    });
    try {
      const project = snapshot.getProject(this.configPath);
      const files = new Map<string, SourceFile>();
      for (const path of paths) {
        const file = project?.program.getSourceFile(path);
        if (file !== undefined) files.set(path, file);
      }
      return files;
    } finally {
      snapshot.dispose();
    }
  }

  /** The result an earlier parse of this path and text made, if retained. */
  private retained(path: string, source: string): SourceFile | undefined {
    for (const entry of this.parsed.get(path) ?? []) if (entry.source === source) return entry.file;
    return undefined;
  }

  /** Retains one parse result, evicting the oldest ones past the source
   * budget. The server budget counts misses only: a retained source is
   * never parsed again, so it never grows a server. */
  private retain(path: string, source: string, file: SourceFile): void {
    let entries = this.parsed.get(path);
    if (entries === undefined) this.parsed.set(path, (entries = []));
    entries.push({ source, file });
    this.retentionOrder.push(path);
    this.retainedSource += source.length;
    // The newest result can put the retained source over the budget by more
    // than the oldest result holds, so keep evicting, oldest first, until it
    // is within the budget again; one eviction per path is not enough when a
    // path has several retained versions.
    while (this.retainedSource > this.parsedSourceBudget) {
      const oldest = this.retentionOrder.shift();
      if (oldest === undefined) break;
      const list = this.parsed.get(oldest);
      const gone = list?.shift();
      if (list === undefined || gone === undefined) continue;
      this.retainedSource -= gone.source.length;
      if (list.length === 0) this.parsed.delete(oldest);
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.files.clear();
    this.parsed.clear();
    this.retentionOrder.length = 0;
    this.retainedSource = 0;
    this.previousPath = undefined;
    this.servedPaths = [];
    this.previousText = undefined;
    this.previousFile = undefined;
    this.api.close();
  }
}
