// Run against the same compiled commands that will go into the Tinycast folder.
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const folder = path.resolve(process.argv[2]);
const finder = "com.apple.finder";
const browser = "com.apple.Safari";
const selection = "  中文\n\t001284  \n";

async function launch(command, { app = browser, next = app, files = ["/tmp/old.md"], text = selection } = {}) {
  let request;
  let frontCalls = 0;
  const calls = [];
  const api = {
    environment: { assetsPath: path.join(folder, "assets"), appearance: "dark" },
    getFrontmostApplication: async () => ({ bundleId: frontCalls++ === 0 ? app : next }),
    getSelectedFinderItems: async () => {
      calls.push("files");
      return files.map(path => ({ path }));
    },
    getSelectedText: async () => {
      calls.push("text");
      if (text instanceof Error) throw text;
      return text;
    },
    showHUD: async message => assert.fail(message),
  };
  const childProcess = {
    spawn(program, args) {
      assert.equal(program, "/usr/bin/open");
      assert.deepEqual(Array.from(args.slice(0, 2)), ["-a", path.join(api.environment.assetsPath, "On Tap.app")]);
      const file = args[2];
      assert.equal(fs.statSync(file).mode & 0o777, 0o600);
      assert.equal(fs.statSync(path.dirname(file)).mode & 0o777, 0o700);
      request = JSON.parse(fs.readFileSync(file, "utf8"));
      fs.unlinkSync(file);
      fs.rmdirSync(path.dirname(file));
      const child = new EventEmitter();
      queueMicrotask(() => child.emit("close", 0));
      return child;
    },
  };
  const mod = { exports: {} };
  const source = fs.readFileSync(path.join(folder, command + ".js"), "utf8");
  vm.runInNewContext(source, {
    module: mod, exports: mod.exports,
    require: id => id === "@raycast/api" ? api : id === "child_process" ? childProcess : require(id),
  });
  await mod.exports.default();
  if (request.captureIssue) {
    assert.equal(request.text, undefined);
    assert.equal(request.path, undefined);
  }
  return { request, calls };
}

async function check() {
  const add = options => launch("quick-add", options);
  for (const app of [browser, "com.apple.Notes", null]) {
    const { request, calls } = await add({ app });
    assert.deepEqual(calls, ["text"]);
    assert.equal(request.text, selection);
    assert.equal(request.path, undefined);
  }
  assert.equal((await add({ app: finder })).request.path, "/tmp/old.md");
  assert.equal((await add({ app: finder, files: ["a", "b"] })).request.captureIssue, "multipleFiles");
  assert.equal((await add({ text: " \n " })).request.captureIssue, "noSelection");
  assert.equal((await add({ text: new Error("Accessibility permission") })).request.captureIssue, "selectionPermission");
  assert.equal((await add({ next: finder })).request.captureIssue, "selectionChanged");
  assert.equal((await add({ app: finder, next: browser })).request.captureIssue, "selectionChanged");
  for (const [command, mode] of [["quick-add-clipboard", "clipboard"], ["search", "search"]]) {
    const { request, calls } = await launch(command, { app: finder });
    assert.equal(request.mode, mode);
    assert.deepEqual(calls, []);
  }
  console.log("On Tap capture checks passed.");
}

check().catch(error => { console.error(error); process.exitCode = 1; });
