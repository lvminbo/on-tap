# 轻记 · On Tap

为 Raycast 和 Tinycast 保存常用的文字、链接、图片、表格和 Markdown。按快捷键打开轻记，搜索并复制需要的内容。

[下载安装包](https://github.com/lvminbo/on-tap/releases/latest) · [English](#english)

![轻记演示，按快捷键打开面板，搜索小林的 App ID 并复制到剪贴板](docs/on-tap-demo.gif)

## 安装前

从 [GitHub Releases](https://github.com/lvminbo/on-tap/releases/latest) 的 **Assets** 下载 `On-Tap-<版本>.zip`，解压。包内有 Raycast 安装脚本和可直接导入的 `Tinycast` 文件夹。轻记面板需要 Apple 芯片 Mac 和 macOS 15 或更新版本，启动器本身也须满足各自的系统要求。

### Raycast

1. 安装并启动 [Raycast](https://www.raycast.com/)，保持网络连接。
2. 双击解压目录中的 `Install Raycast.command`。也可以在该目录打开终端执行 `zsh "./Install Raycast.command"`。安装器确认 Raycast 可用后，会使用当前终端里的 Node.js 22.14 或更新版本和 npm 或 pnpm。缺少运行环境时，它会从 [Node.js 官网](https://nodejs.org/) 下载并校验临时运行时，安装结束后自动清理。
3. 终端显示 `built extension successfully` 后，在 Raycast 搜索 **轻记**。确认能打开面板后，在终端按 `Ctrl+C` 结束开发监听。已安装的命令可以继续使用。
4. 到 Raycast **设置 → Extensions**，找到 **On Tap · 轻记**，为需要的命令分别录入快捷键。

Raycast 的本地安装方式见 [Raycast 开发文档](https://developers.raycast.com/basics/create-your-first-extension)。

### Tinycast

1. 在 [Tinycast](https://tinycast.dev/) 打开 **设置 → Extensions**，启用扩展。
2. 在 **Install → Add from folder** 中选取解压后的 **Tinycast** 文件夹。该文件夹直接包含 `package.json`、已构建的命令和 `assets`。这一步可独立完成，无需 Node.js。
3. 打开 Tinycast，搜索 **轻记**。在扩展设置里为 **搜索轻记**、**快速加入选区** 和 **快速加入剪贴板** 分别录入快捷键。

也可以在安装了 Raycast 版后，从 Tinycast 的 **Import from Raycast** 导入轻记。见 [Tinycast 扩展安装说明](https://tinycast.dev/docs/extensions/installing/) 和 [快捷键说明](https://tinycast.dev/docs/reference/hotkeys/)。

两个启动器同时运行时，给它们分配不同的全局快捷键。

## 使用

- **搜索轻记** 支持标题、正文和表格字段模糊搜索，也可以组合输入表名、列名和值，例如「开发账号 App ID 小林」。方向键切换条目，回车复制默认列。明确命中一个字段时，可按 `⌥↵` 复制底部提示的字段。双击标题复制整项，双击表格字段复制该值。
- **快速加入选区** 在浏览器或其他 App 里选中文字，按快捷键后修改并保存。在访达里可选中单个文件导入。读取时如果切换了应用，轻记会提示重新选择。若读不到选区，可检查启动器的辅助功能权限，或复制后点「从剪贴板填入」。
- **快速加入剪贴板** 复制一段文字、网址或图片后，按快捷键打开预览，确认后按 `⌘↵` 保存。遇到相同文本或网址时，可打开已有条目，也可选择仍然保存。
- **从 Tinycast 历史粘贴** 在编辑器里选中要替换的文字，或把光标放到名称、正文、Markdown 或表格单元格中。点「剪贴板历史」或按 Tinycast 的历史快捷键，选择一条记录并执行「粘贴」（默认 `↵`）。想把历史记录单独保存为新条目，可以先在历史中执行「复制到剪贴板」（默认 `⌘↵`），再运行「快速加入剪贴板」。[Tinycast 剪贴板历史说明](https://tinycast.dev/docs/features/clipboard/)
- **从剪贴板填入** 选中要替换的文字或把光标放到插入位置，再点「从剪贴板填入」。例如，选中某个 User ID 后填入新值，其他字段保持原样。粘贴多行多列数据时，从当前单元格开始填入，按 ⌘Z 可撤销。
- **图片** 在快速加入里选择「图片」后，可选取文件或从剪贴板粘贴。已有正文不会被误粘贴的图片覆盖。
- **表格** 直接编辑表头和单元格，用「新增行」「新增列」扩充，或定位到单元格后使用「插入…」。插入或移除行列、粘贴多格数据后，可按 `⌘Z` 或点「撤销表格操作」。支持导入 CSV、TSV，以及复制单元格、一个范围或整表。
- **Markdown** 导入 `.md`，或创建 Markdown 条目，在同一个输入区域实时排版。复制时得到 Markdown 源文本。

点到面板外或切到其他 App 时，面板会收起。如果当时正在编辑，重新打开「搜索轻记」可继续编辑。

面板跟随 macOS 首选语言显示简体中文或英文，并采用启动器的浅色或深色外观。两个启动器共用本地资料。旧版「常用信息库」的内容会继续从 `~/Library/Application Support/Quick Info Library` 读取。备份时复制整个文件夹。

从 v1.3.2 起，GitHub 安装包里的「轻记.app」使用 Developer ID 签名和 Apple 公证。如果旧版弹出验证提示，请下载新版。Tinycast 可以用 **Add from folder** 重新导入新版的 `Tinycast` 文件夹。此前保存的资料会继续使用。

## 从源码构建

需要 Xcode Command Line Tools、Node.js 22.14 或更新版本和 pnpm 11。

```sh
git clone https://github.com/lvminbo/on-tap.git
cd on-tap
pnpm install --frozen-lockfile --ignore-scripts
pnpm run build:helper
pnpm run dev
```

`pnpm run dev` 会在 Raycast 注册扩展。要构建含两套安装文件的 ZIP，安装依赖后执行 `./scripts/package-release.sh`。产物默认位于 `build/releases/`，其中的 `Tinycast` 文件夹可单独导入。

### 发布签名与公证

面向其他 Mac 发布时，使用 Developer ID Application 签名，并通过已保存的 Apple 钥匙串公证配置提交应用。

```sh
ON_TAP_SIGN_IDENTITY="Developer ID Application: …" ON_TAP_NOTARY_PROFILE="your-keychain-profile" ./scripts/package-release.sh
```

脚本会在两个安装目录中各放一份带公证票据的应用。公证配置的创建方式见 [Apple Developer 公证文档](https://developer.apple.com/documentation/security/customizing-the-notarization-workflow/)。

## English

On Tap saves text, links, images, tables, and Markdown for reuse. Open it with a shortcut, search the library, and press Return to copy. The bundled panel requires an Apple silicon Mac running macOS 15 or later.

[Watch the 7-second demo](docs/on-tap-demo.gif) to see how to find and copy a saved App ID.

**Quick Add Selection** captures highlighted text from the current app or a single selected file in Finder. If the active app changes during capture, On Tap asks you to select the content again. **Quick Add Clipboard** opens a draft from the current clipboard. Review the text, link, or image and press Command+Return to save.

**Use Clipboard** replaces selected text or inserts at the cursor. For example, select a User ID to replace just that value. Multi-cell data fills the table starting at the current cell. Press Command+Z to undo the paste. To replace existing text with an image, choose the Image type first.

To paste into a field, put the cursor in the title, body, Markdown editor, or table cell. Click **Tinycast History** or use Tinycast’s history shortcut, then choose **Paste** (Return by default). To save a history item as a separate entry, choose **Copy to Clipboard** (Command+Return by default) and run **Quick Add Clipboard**. [Tinycast Clipboard History](https://tinycast.dev/docs/features/clipboard/)

Double-click an item title to copy the full item, or double-click a table field to copy its value. The panel closes and shows a brief confirmation. Clicking outside or switching apps also closes the panel. Open Search On Tap again to resume an active edit.

Search a table name, column name and cell value together. Press Return for the default column or Option+Return for the matching column when one is shown. Use Insert in the table editor to add rows or columns at the current position, and undo structural changes with Command+Z or the undo button. When saving duplicate text or URLs, you can open the existing item or save another copy.

### Install in Raycast

1. Download `On-Tap-<version>.zip` from [Releases](https://github.com/lvminbo/on-tap/releases/latest) and extract it.
2. Start Raycast and run `Install Raycast.command` from the extracted folder. The installer needs a network connection. It uses Node.js 22.14+ and npm or pnpm when available. Otherwise, it downloads and verifies an official temporary Node.js runtime and removes it when setup ends.
3. Search **On Tap** in Raycast. Once the extension builds, press `Ctrl+C` in Terminal to stop the watcher. Assign command hotkeys in **Settings → Extensions**.

See the [Raycast local extension guide](https://developers.raycast.com/basics/create-your-first-extension).

### Install in Tinycast

1. Extract the release ZIP. In Tinycast **Settings → Extensions**, enable extensions.
2. Go to **Install → Add from folder** and select the bundled **Tinycast** folder. It contains the manifest, built commands, and assets. Tinycast can also import the installed Raycast copy using **Import from Raycast**.
3. Search **On Tap**. Assign hotkeys to **Search On Tap**, **Quick Add Selection**, and **Quick Add Clipboard** in Settings.

See the [Tinycast extension guide](https://tinycast.dev/docs/extensions/installing/). On Tap uses one local library for both launchers at `~/Library/Application Support/Quick Info Library`, including data saved by earlier versions. The panel follows the macOS preferred language and the launcher's appearance.

GitHub releases from v1.3.2 ship a Developer ID-signed and Apple-notarized panel. If a previous build triggered a verification warning, download the new release and import its `Tinycast` folder again.
