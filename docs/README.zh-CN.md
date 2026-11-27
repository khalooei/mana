# MoAssistant

**适用于 GNOME 桌面的个人语音听写与口述记录助手**

开发者 **Mohammad Khalooei**

[English](../README.md) · [فارسی](README.fa.md) · [العربية](README.ar.md) · **简体中文**

![MoAssistant 音频来源菜单和英文界面中的右对齐波斯语转写](preview.png)

点击悬浮圆钮开始录音，说完后停顿或再点一次即可转写。结果会显示在圆钮旁边。圆钮待机时有柔和的光晕，录音或转写时动画会加快。按住鼠标左键可将圆钮拖至任意位置，扩展会记住该位置。可在桌面设置中将圆钮移回屏幕角落或启用自动复制。界面支持简体中文、英语、波斯语和阿拉伯语。

## 在 Ubuntu 26.04 和 GNOME Shell 50 上安装

如果尚未安装依赖，请运行：

```sh
sudo apt install python3 libglib2.0-bin gir1.2-gstreamer-1.0 gstreamer1.0-plugins-base \
  gstreamer1.0-plugins-good gir1.2-soup-3.0 gir1.2-secret-1 xdg-desktop-portal
```

从 **Releases** 下载 `moassistant.shell-extension.zip` 和 `install.sh`，将两者放在同一目录，再以桌面用户身份运行安装脚本。

```sh
cd ~/Downloads
sh ./install.sh
```

首次从 ZIP 安装后，请注销 GNOME 再登录。安装程序会启用扩展，重新登录后圆钮会自动出现。右键单击圆钮即可打开设置。

从 1.3.0 或更早版本升级时，请运行一次当前安装程序以切换扩展标识。已保存的设置和 API 密钥会保留。

## 录音、实时转写和音频文件

- 点击圆钮开始录音。说话后静音约 1.6 秒时会自动结束，并弹出最终文本。也可再次点击提前结束。
- 将鼠标停留在圆钮上或双击可打开输入菜单。可选择实时转写，或上传最大 25 MB 的本地音频或视频。实时模式定期向服务发送录音快照，结束后请求最终转写。
- 文本方向由首个具有明确方向的字符决定。即使界面为英文，波斯语和阿拉伯语文本也从右边开始。

## 配置 OpenAI 兼容 API

在**语音转文字**页面输入 API 基础地址，例如 `https://api.openai.com/v1` 或 `http://localhost:8000/v1`，也可以输入完整的 `…/audio/transcriptions` 端点。填写服务支持的模型名称，例如 `whisper-1`。如果服务需要 API 密钥，请一并填写。各服务的密钥会按服务来源独立存储在系统密钥环中。

语音语言留空时由服务自动识别，也可以指定 `zh`、`en`、`fa` 或 `ar`。语音语言和界面语言可独立选择。点击**保存服务设置**应用更改。

服务需接受 `multipart/form-data` 格式的 `POST /audio/transcriptions` 请求。录音结束后，WAV 文件会发送到配置的服务，并在请求结束或取消后删除。录音最长为 90 秒。

## 自动更新

打开**设置 → 更新**，启用**自动安装更新**。官方仓库地址已预填。如需使用其他受信任的公共仓库，请按 `owner/repo` 格式输入并按 Enter 保存。点击**检查更新**可立即检查并查看下载百分比和安装进度。

扩展运行时每日检查稳定发行版，安装前核对 SHA-256 摘要和 GNOME Shell 兼容性。更新安装后，注销并重新登录即可加载新版本。

## 悬浮圆钮未出现

从 ZIP 安装后，请注销 GNOME 再登录。如果圆钮仍未出现，请在 **Extensions** 应用中确认扩展开关和 MoAssistant 都已启用。

```sh
gnome-extensions info moassistant@moassistant.local
```

扩展运行时，`State` 显示为 `ACTIVE`。右键单击圆钮可打开设置。
