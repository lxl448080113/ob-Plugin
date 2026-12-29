# Xiaohongshu Importer Plus

An Obsidian plugin for importing Xiaohongshu (小红书) notes into your vault with configurable default folders, configurable frontmatter fields, local image downloads, and video links.

一个用于将小红书笔记导入 Obsidian 的插件，支持配置默认笔记文件夹、图片文件夹、Frontmatter 字段、本地图片下载，以及视频链接保存。

## Features/功能特性

- Import Xiaohongshu share text or note URLs directly into Obsidian
- Configure default note and image folders in plugin settings
- Configure frontmatter fields with editable order, enable state, and default values
- Support frontmatter placeholders: `{{date}}`, `{{title}}`, `{{source}}`, `{{videoUrl}}`
- Download note images into your vault and write Markdown image links back into the note
- Stream videos inline, keep the original note link, and refresh expired playback URLs manually

- 支持将小红书分享文本或笔记链接直接导入 Obsidian
- 支持在插件设置中配置默认笔记文件夹和图片文件夹
- 支持配置 Frontmatter 字段，包括字段顺序、启用状态和默认值
- 支持 Frontmatter 占位符：{{date}}、{{title}}、{{source}}、{{videoUrl}}
- 支持将笔记图片下载到本地库中，并在笔记正文中写入 Markdown 图片链接
- 在笔记内在线播放视频，保留原文，支持手动刷新播放地址，不下载视频文件

## Installation/安装方式

### Manual install/手动安装

1. Download `main.js`, `manifest.json`, and `styles.css` from the latest GitHub Release.
2. Create a folder named `xhs-importer` under your vault's `.obsidian/plugins/`.
3. Copy the three files into that folder.
4. Reload Obsidian and enable **Xiaohongshu Importer Plus** in Community Plugins.

1. 从最新的 GitHub Release 中下载 main.js、manifest.json 和 styles.css。
2. 在你的 Obsidian 库中创建以下插件文件夹
3. 将上述三个文件复制到该文件夹中。
4. 重新加载 Obsidian，并在“第三方插件”中启用 Xiaohongshu Importer Plus。

### GitHub Release install/通过 GitHub Release 安装

1. Open the latest release in this repository.
2. Download the plugin assets or the bundled zip package.
3. Extract the files into `.obsidian/plugins/xhs-importer/`.
4. Reload Obsidian and enable the plugin.

1. 打开本仓库的最新 Release 页面。
2. 下载插件文件，或下载已打包好的 zip 文件。
3. 将文件解压到以下目录：`.obsidian/plugins/xhs-importer/`.
4. 重新加载 Obsidian，并启用该插件。

## Configuration/插件配置

The plugin settings page includes:

- **Default note folder**: where imported Markdown notes are created
- **Default image folder**: where downloaded images are saved
- **Download images**: toggle local image downloads on or off
- **Frontmatter Fields**: add, remove, reorder, enable, or disable frontmatter fields

插件设置页包含以下选项：

* 默认笔记文件夹：导入后的 Markdown 笔记保存位置
* 默认图片文件夹：下载后的图片保存位置
* 下载图片：是否将图片下载到本地
* Frontmatter 字段：添加、删除、排序、启用或禁用 Frontmatter 字段

The default frontmatter preset includes:
默认 Frontmatter 预设如下：

```yaml
---
aliases:
created: {{date}}
tags:
  - 类型/摘录
  - 状态/待加工
上级概念:
---
```


## Usage/使用方法

1. Click the ribbon icon or run the command `Import Xiaohongshu note`.
2. Paste a Xiaohongshu share text snippet or direct note URL.
3. Choose whether to download images locally for this import.
4. The plugin creates a note with frontmatter,正文内容, and media links in your configured folders.

1. 点击侧边栏图标，或运行命令 Import Xiaohongshu note。
2. 粘贴小红书分享文本片段或直接笔记链接。
3. 选择本次导入是否下载图片到本地。
4. 插件会根据你的配置，在指定文件夹中创建一篇包含 Frontmatter、正文内容和媒体链接的笔记。

### Video playback / 视频播放

Open an imported video note in Reading view and press Play. Use **刷新视频** below the player or run **刷新当前笔记的小红书视频** to retrieve a fresh URL. The command can also update an older note with a single linked cover from this plugin. Refresh affects the player, not custom frontmatter.

在阅读视图中打开视频笔记，点击播放。地址失效时，点击播放器下的 **刷新视频**，或运行命令 **刷新当前笔记的小红书视频**。旧版笔记若保留了插件生成的单个带原文链接的封面，也可以用此命令升级。刷新只改播放器区域，不重写自定义属性。

## Known limitations/已知限制

- Parsing depends on the current Xiaohongshu page structure and embedded page data.
- If Xiaohongshu changes its frontend structure, title, content, image, or video parsing may need updates.
- Streaming requires a network connection and a supported codec. Opening a video note can request metadata from the video host. Refresh needs an accessible original page.

- 解析结果依赖小红书当前网页结构和页面内嵌数据。
- 如果小红书调整前端结构，标题、正文、图片或视频解析逻辑可能需要同步更新。
- 视频需要联网和设备解码支持。打开笔记可能向视频服务请求元数据，原文不可访问时无法刷新地址。

## Acknowledgements/

This plugin is adapted from the original `xiaohongshu-importer` plugin by `bnchiang96`.

## Support the Author/支持作者

If this plugin saves you time or makes your Obsidian workflow smoother, you are welcome to support me with a cup of coffee.

如果这个插件帮你节省了时间，或者让你的 Obsidian 工作流更顺手，欢迎各位富哥随缘支持一下。

<img width="308" height="344" alt="support-author-wechat-alipay-bilingual-title" src="https://github.com/user-attachments/assets/8efa5e62-c6ef-43a6-84ed-3c3b3d07e22c" />
