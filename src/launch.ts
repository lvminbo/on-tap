import { environment, getFrontmostApplication, getSelectedFinderItems, getSelectedText, showHUD } from "@raycast/api";
import { spawn } from "child_process";
import { chmod, mkdtemp, rmdir, unlink, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";

type LaunchMode = "search" | "add" | "clipboard";

async function selection(origin?: string) {
  // Tinycast can return a selection from a background Finder window.
  if (origin === "com.apple.finder") {
    const files = await getSelectedFinderItems().catch(() => []);
    if (files.length > 1) return { captureIssue: "multipleFiles" };
    if (files[0]?.path) return { path: files[0].path };
  }

  try {
    const text = await getSelectedText();
    if (text?.trim()) return { text };
  } catch (error) {
    if (/accessibility|辅助功能/i.test(String(error))) return { captureIssue: "selectionPermission" };
  }
  return { captureIssue: "noSelection" };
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
    let origin = await getFrontmostApplication().catch(() => undefined);
    let captured = mode === "add" ? await selection(origin?.bundleId) : {};
    // Reading the selection can span a focus change (e.g. an Accessibility prompt).
    if (mode === "add" && origin?.bundleId && !("captureIssue" in captured)) {
      const current = await getFrontmostApplication().catch(() => undefined);
      if (current?.bundleId && current.bundleId !== origin.bundleId) {
        captured = { captureIssue: "selectionChanged" };
        origin = current;
      }
    }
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
