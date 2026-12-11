// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import { Ts7Api as ConnectedTs7Api } from "./api.js";
import { ts7Executable } from "./executable.js";
import { Ts7RpcClient } from "./rpc-client.js";
import { TS7_FILE_SYSTEM_CALLBACKS, type Ts7FileSystem } from "./rpc-filesystem.js";
import { spawnTs7Wire } from "./rpc-process.js";

/** Platform-package discovery (executable.ts) and process creation remain at the host boundary. The session itself
 * uses no SDK implementation or Node process. */
export { ts7Executable };

export class Ts7Api extends ConnectedTs7Api {
  constructor(options: { cwd: string; fs: Ts7FileSystem; collectTiming?: boolean }) {
    const timing = options.collectTiming ?? false;
    const args = ["--api", "--cwd", options.cwd, `--callbacks=${TS7_FILE_SYSTEM_CALLBACKS}`];
    if (timing) args.push("--timing");
    const rpc = new Ts7RpcClient(spawnTs7Wire(ts7Executable(), args));
    super(rpc, options.fs, timing);
  }
}
