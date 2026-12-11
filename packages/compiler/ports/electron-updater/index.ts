// electron-updater on a native build: a typed port scriptw builds in place of the npm package (src/frontend/typed-ports.ts).
// The package downloads the app's next Electron build from its feed and installs it; a native build is one executable
// that feed does not carry, so there is nothing it could install. The port answers as electron-updater does when its
// updater is inactive (an app that is not packaged): checking for updates resolves null and emits nothing, so nothing
// prints at start and an app's "Check for Updates…" finds nothing to show (the owner's decision for 0.5.0). Downloading
// an update rejects with the reason.
import { EventEmitter } from "node:events";

export interface UpdateInfo {
  version: string;
  releaseDate: string;
}

export interface UpdateCheckResult {
  updateInfo: UpdateInfo;
  isUpdateAvailable: boolean;
}

const REASON = "updates are not available in a native build: the app's update feed carries Electron builds";

export class AppUpdater extends EventEmitter {
  autoDownload = true;
  autoInstallOnAppQuit = true;
  autoRunAppAfterInstall = true;
  allowPrerelease = false;
  allowDowngrade = false;
  fullChangelog = false;
  forceDevUpdateConfig = false;
  disableWebInstaller = false;
  channel: string | null = null;
  logger: { info(m: unknown): void; warn(m: unknown): void; error(m: unknown): void } | null = null;

  checkForUpdates(): Promise<UpdateCheckResult | null> {
    return Promise.resolve(null);
  }

  checkForUpdatesAndNotify(): Promise<UpdateCheckResult | null> {
    return this.checkForUpdates();
  }

  downloadUpdate(): Promise<string[]> {
    return Promise.reject(new Error(REASON));
  }

  quitAndInstall(): void {}

  setFeedURL(): void {}

  getFeedURL(): string | null {
    return null;
  }

  isUpdaterActive(): boolean {
    return false;
  }
}

export const autoUpdater = new AppUpdater();
export class MacUpdater extends AppUpdater {}
export class NsisUpdater extends AppUpdater {}
export class AppImageUpdater extends AppUpdater {}
export class CancellationToken {
  cancelled = false;
  cancel(): void {
    this.cancelled = true;
  }
}
export default { autoUpdater };
