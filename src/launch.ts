import { environment, getFrontmostApplication, getSelectedFinderItems, getSelectedText, showHUD } from "@raycast/api";
import { spawn } from "child_process";
import { chmod, mkdtemp, rmdir, unlink, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";

type LaunchMode = "search" | "add";

async function selection() {
  try {
    const files = await getSelectedFinderItems();
    if (files.length) return { path: files[0].path };
  } catch {
    // Finder is not frontmost.
  }

  try {
    return { text: await getSelectedText() };
  } catch {
    return {};
  }
}

function launchHelper(application: string, request: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("/usr/bin/open", ["-a", application, request], { stdio: "ignore" });
    child.once("error", reject);
    child.once("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error("The macOS panel did not open."));
    });
  });
}

export async function launch(mode: LaunchMode) {
  let requestDirectory: string | undefined;
  let requestPath: string | undefined;
  try {
    const origin = await getFrontmostApplication().catch(() => undefined);
    const captured = mode === "add" ? await selection() : {};
    const directory = await mkdtemp(join(tmpdir(), "quick-info-"));
    requestDirectory = directory;
    await chmod(directory, 0o700);
    const path = join(directory, "launch.qilrequest");
    requestPath = path;
    await writeFile(
      path,
      JSON.stringify({ version: 1, mode, appearance: environment.appearance, origin: origin?.bundleId, ...captured }),
      { mode: 0o600, flag: "wx" },
    );
    await launchHelper(join(environment.assetsPath, "On Tap.app"), path);
  } catch {
    if (requestPath) await unlink(requestPath).catch(() => undefined);
    if (requestDirectory) await rmdir(requestDirectory).catch(() => undefined);
    const chinese = typeof Intl !== "undefined" && Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase().startsWith("zh");
    await showHUD(chinese ? "无法打开轻记，请检查插件是否安装完整。" : "Could not open On Tap. Check the extension installation.");
  }
}
