# t3-desktop-tweaks

给 **Windows x64 上的 T3 Code 0.1.14** 加一个输入框上下文指示器，补齐模型选择器中文，可选显示 DeepSeek 和豆包的客户端图标。非官方项目，只针对下述原版构建，不承诺兼容新版。

| 功能 | 效果 |
| --- | --- |
| 上下文指示器 | 复用提供方上报的用量；有窗口上限时显示占比，没有数据时显示占位符，不估算额度。 |
| 简体中文模型选项 | 翻译推理强度、速度、网络安全访问等标签，不改模型名、模型 ID、实际参数或快捷键。英文界面保持原样。 |
| 可选品牌图标 | 为名为 `DeepSeek Harness` 和 `豆包 CLI` 的本地 ACP 实例显示各自图标，隐藏这两个图标右下角的缩写。其他实例仍用原样式。 |

## 先试跑

需要 Node.js 22 或更高版本、Windows PowerShell，以及安装在当前用户默认目录下的 T3 Code。无需 npm install、API Key 或管理员权限。从仓库根目录执行：

```powershell
node --test test/tweaks.test.mjs
node tweak.mjs check
```

`check` 在临时目录构建、检查 JavaScript 语法，逐文件比较修改前后的内容，不覆盖安装文件。原版 `resources/server.asar` 的 SHA-256 必须是 `c4f39ab47fbef6984e504ccddbdeb40d85e00d9b3464bb0d9265e172df6b2836`；同版本不同构建、其他补丁或新版都会被拒绝。不要为了通过检查而改写哈希。

## 安装与还原

完全退出 T3 Code（包括托盘），在**独立 PowerShell 窗口**运行：

```powershell
node tweak.mjs apply
# 需要还原时，先退出 T3，再运行：
node tweak.mjs restore
```

如果还需要品牌图标，把下面两个示例参数替换为自己的文件路径。先用 `check`，通过后用相同参数运行 `apply`：

```powershell
node tweak.mjs check --icons "<DeepSeek安装目录>\resources\app.asar" "<豆包安装目录>\icon.ico"
```

两个图标均从本机客户端提取；未安装两者或客户端资源版本不匹配时，可不加 `--icons` 使用其他功能。工具会在当前用户的 `.t3/backups/t3-desktop-tweaks` 创建备份，只在当前文件与预期版本匹配时替换或还原。不修改 Electron 校验策略，不修改提供方设置，也不会主动关闭 T3。升级前建议先还原。

## 接入本地 ACP

这一步与界面补丁独立。T3 的「设置 → 智能体提供方 → 添加提供方 → 本地 ACP 命令」可以直接接入已安装的客户端。**每个参数单独占一个输入框。**

| 显示名称 | 可执行文件 | 参数（按顺序） |
| --- | --- | --- |
| DeepSeek Harness | `powershell.exe` | `-NoProfile`、`-NonInteractive`、`-Command`、`& '<本机 dsh.cmd 的完整路径>' --profile acp` |
| 豆包 CLI | 官方 CLI 的 `doubao.exe`，不是桌面启动器 | `acp`、`serve` |

DeepSeek 使用[官方 ACP profile](https://github.com/deepseek-ai/deepseek-harness/tree/master/packages/acp/acp)；豆包使用[官方 CLI](https://www.npmjs.com/package/@bytedance/doubao-cli)，先在本机运行 `doubao login`，再用 `doubao model list` 查询当前账号实际可用模型。不要上传密钥、扫码图片、账号配置或对话数据库。

## 发布边界

仓库只有补丁源码、测试和文档，不分发原版或修改后的 ASAR、客户端程序、品牌图标、个人配置、日志或聊天数据。补丁工具本身无需联网；提供方登录与推理由各自的客户端负责。

代码使用 [MIT License](LICENSE)。适配用的短定位片段来自 [T3 Code](https://github.com/pingdotgg/t3code)；T3 Code、DeepSeek 和豆包的名称、商标和图形属于各自权利人。
