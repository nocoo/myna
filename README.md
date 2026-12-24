<p align="center"><img src="logo.png" width="128" alt="Myna logo" /></p>
<h1 align="center">Myna</h1>
<p align="center">基于 Gemini 4 Live 的 YouTube 视频实时语音同传工作台。</p>
<p align="center"><a href="docs/README.en.md">English</a></p>

## 这是什么

Myna 在浏览器中直接流式播放任意 YouTube 视频，并通过 Google 的 `gemini-4-live-translate` 与 `gemini-4-live` 模型提供低延迟实时语音同传与同步双语字幕归档。工作台采用轻量级 Vite 7 与原生 ES 模块构建，通过本地代理转发音频流并保护 API 密钥安全。

## 功能

- **同传席位界面（Delegate Desk）**：高对比度报刊风浅色工作台，集成全宽视频舞台、波形进度条、双语字幕栏与底部控制席位。
- **数字编号语言频道**：支持 8 种目标语言（`en`、`zh-CN`、`ja`、`ko`、`es`、`fr`、`de`、`ru`），支持方向键切换与实时会话热切换。
- **双音色模式与地道口音**：支持保留原声色同传（`Live Translate · 保音色`）、预置标准母语声线（`Live Translate · 标准音`）以及通用 `Gemini 4 Live`。
- **自适应双轨音频引擎**：推子前 `AudioWorklet` 采集（16 kHz 单声道 PCM16）、带 Catmull-Rom 重采样与静音压缩的自适应抖动缓冲，以及原声自动闪避（auto-ducking）。
- **实时遥测与历史记录**：可展开的双轨示波器与抖动缓冲指标、精选预设、影院模式（`T`）、快捷键面板（`?`）及本地 50 条播放历史。

## 使用

1. 安装依赖并配置 Gemini API 密钥：

   ```bash
   bun install
   export GEMINI_API_KEY="your-api-key"
   ```

2. 启动本地工作台并在浏览器打开 `http://localhost:5200`：

   ```bash
   bun run dev
   ```

3. 选择内置精选预设或粘贴任意 YouTube 链接/11 位视频 ID，点击「开始同传播放」即可开始实时同传。

## 开发

- **运行环境**：Bun 1.5+（包管理与静态检查）、Node.js 20+（Vite / `ws` 本地运行与校验脚本）、[`uv`](https://docs.astral.sh/uv/)（通过 `uvx` 按需调用 `yt-dlp` 代理 YouTube 视频流）与 `ffmpeg`。
- **密钥配置**：本地代理按顺序读取 `GEMINI_API_KEY`、`GOOGLE_API_KEY`，若未设置则回退读取 `~/.config/magpie/providers.json` 中的 `google.key`。
- **常用命令**：

  ```bash
  bun run dev      # 启动 Vite 开发服务器与本地代理 (http://localhost:5200)
  bun run build    # 构建生产包至 dist/
  bun run preview  # 预览生产构建产物
  bun run check    # 执行 bun fmt / bun lint / bun check 静态检查
  ```

## 测试

以下实测脚本均需先启动 `bun run dev`（监听 `http://localhost:5200`）并确保已配置有效 Gemini API 密钥：

```bash
bun run check:proxy    # 验证 /api/youtube/* 代理、ffmpeg 解码与 /gemini/live 实时翻译通路
bun run check:browser  # 启动本机 Chrome CDP (9344) 验证播放、同传、拖拽定位与 50 条历史持久化
```

## 技术栈

- **前端框架与构建**：Vite 7、原生 ES 模块（MVVM 分层：`src/models/`、`src/viewmodel/`、`src/view/`）与原生 CSS。
- **音频管线**：Web Audio API `AudioWorklet`（16 kHz PCM16 采集、自适应抖动缓冲回放与双轨自动闪避）。
- **本地代理**：Vite 中间件、`ws`（`/gemini/live` 双向 WebSocket 转发）与 `uvx yt-dlp`（带 `/tmp` 磁盘缓存与 HTTP `206` Range 支持）。
- **AI 模型**：Google Gemini 4 Live API（`gemini-4-live-translate`、`gemini-4-live`）。

## 文档

- [产品规格 (PRODUCT.md)](PRODUCT.md)
- [设计规范 (DESIGN.md)](DESIGN.md)
- [开发契约 (AGENTS.md)](AGENTS.md)
- [事故复盘 (Retrospective.md)](Retrospective.md)

## 许可证

[MIT](LICENSE) © 2026 nocoo
