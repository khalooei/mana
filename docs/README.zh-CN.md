# MoAssistant

**适用于 GNOME 桌面的个人语音听写与口述记录助手**

开发者 **Mohammad Khalooei**

[English](../README.md) · [فارسی](README.fa.md) · [العربية](README.ar.md) · **简体中文**

点击悬浮圆钮开始录音，再点一次即可转写。结果会显示在圆钮旁边。圆钮待机时有柔和的光晕，录音或转写时动画会加快。按住鼠标左键可将圆钮拖至任意位置，扩展会记住该位置。可在桌面设置中将圆钮移回屏幕角落或启用自动复制。界面支持简体中文、英语、波斯语和阿拉伯语。

## 在 Ubuntu 26.04 和 GNOME Shell 50 上安装

如果尚未安装依赖，请运行：

```sh
sudo apt install python3 glib2.0-bin gstreamer1.0-tools gstreamer1.0-plugins-base \
  gstreamer1.0-plugins-good gir1.2-soup-3.0 gir1.2-secret-1
```

从 GitHub 仓库的 **Releases** 页面下载 ZIP 文件。如果文件位于下载目录，运行以下命令。也可以在项目目录中运行 `./install.sh` 安装本地包。

```sh
gnome-extensions install --force ~/Downloads/moassistant@yasP.local.shell-extension.zip
gnome-extensions enable moassistant@yasP.local
```

如果 GNOME 尚未发现扩展，请注销并重新登录，然后再次运行 `enable` 命令。右键点击圆钮即可打开设置，也可以运行 `gnome-extensions prefs moassistant@yasP.local`。

## 配置 OpenAI 兼容 API

在**语音转文字**页面输入 API 基础地址，例如 `https://api.openai.com/v1` 或 `http://localhost:8000/v1`，也可以输入完整的 `…/audio/transcriptions` 端点。填写服务支持的模型名称，例如 `whisper-1`。如果服务需要 API 密钥，请一并填写。各服务的密钥会按服务来源独立存储在系统密钥环中。

语音语言留空时由服务自动识别，也可以指定 `zh`、`en`、`fa` 或 `ar`。语音语言和界面语言可独立选择。点击**保存服务设置**应用更改。

服务需接受 `multipart/form-data` 格式的 `POST /audio/transcriptions` 请求。录音结束后，WAV 文件会发送到配置的服务，并在请求结束或取消后删除。录音最长为 90 秒。

## 自动更新

打开**设置 → 更新**，启用**自动安装更新**。官方仓库地址已预填。如需使用其他受信任的公共仓库，请按 `owner/repo` 格式输入并按 Enter 保存。点击**检查更新**可立即检查。

扩展运行时每日检查稳定发行版，安装前核对 SHA-256 摘要和 GNOME Shell 兼容性。更新安装后，注销并重新登录即可加载新版本。

## 构建和发布

运行 `./build.sh`，安装包会生成在 `dist/`。将项目内容（包括 `.github`）提交到公共 GitHub 仓库的根目录，然后推送 `v1.2.0` 标签以创建发行版。后续发行时，请递增 `metadata.json` 的整数 `version`，并推送与 `version-name` 对应的 `v` 前缀标签。
