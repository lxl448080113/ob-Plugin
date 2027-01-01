/*
 * Xiaohongshu Importer plugin
 * Customized for local vault workflow
 */

const {
  Modal,
  Notice,
  Plugin,
  PluginSettingTab,
  Setting,
  normalizePath,
  requestUrl,
} = require("obsidian");

const DEFAULT_SETTINGS = {
  noteFolder: "00.收集箱",
  imageFolder: "附件/XHS",
  downloadMedia: true,
  frontmatterFields: [],
};

const XHS_SHORT_LINK_HOSTS = new Set(["xhslink.com", "xhslink.cn"]);
const XHS_NOTE_HOSTS = new Set([
  "xiaohongshu.com", "www.xiaohongshu.com", "rednote.com", "www.rednote.com",
]);
const XHS_REQUEST_HEADERS = Object.freeze({
  Accept: "text/html,application/xhtml+xml",
  "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36",
});
// Some notes redirect logged-out desktop visitors to /?undertake_note_error=unavailable
// while the mobile page still serves them.
const XHS_MOBILE_USER_AGENT =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

function cleanURLCandidate(candidate) {
  return candidate
    .replace(/[\u200B-\u200D\u2060\uFEFF]/gu, "")
    .replace(/[.,，。;；!！?？、)\]}>）】》」』]+$/u, "");
}

function normalizeXHSURL(candidate) {
  try {
    const parsed = new URL(cleanURLCandidate(candidate));
    if (!["http:", "https:"].includes(parsed.protocol)) {
      return null;
    }

    if (parsed.username || parsed.password || parsed.port) {
      return null;
    }

    const hostname = parsed.hostname.toLowerCase().replace(/\.$/, "");
    if (XHS_SHORT_LINK_HOSTS.has(hostname)) {
      const pathSegments = parsed.pathname.split("/").filter(Boolean);
      if (pathSegments.length < 2) {
        return null;
      }

      parsed.protocol = "https:";
      parsed.hostname = hostname;
      parsed.hash = "";
      return parsed.toString();
    }

    if (!XHS_NOTE_HOSTS.has(hostname)) {
      return null;
    }

    const notePathMatch = parsed.pathname.match(
      /^\/(discovery\/item|explore|search_result|user\/profile\/[a-zA-Z0-9]+)\/([a-zA-Z0-9]+)\/?$/,
    );
    if (!notePathMatch) {
      return null;
    }

    parsed.protocol = "https:";
    parsed.hostname = "www.xiaohongshu.com";
    parsed.hash = "";
    if (notePathMatch[1] === "explore") {
      parsed.pathname = `/discovery/item/${notePathMatch[2]}`;
    }

    return parsed.toString();
  } catch (_error) {
    return null;
  }
}

function extractXHSURL(text, keepOriginal = false) {
  const candidates =
    String(text || "").match(
      /https?:\/\/[^\s\u200B-\u200D\u2060\uFEFF<>"'`,，。；！？？、)\]}>）】》」』]+/giu,
    ) || [];
  for (const candidate of candidates) {
    const normalized = normalizeXHSURL(candidate);
    if (normalized) {
      return keepOriginal ? cleanURLCandidate(candidate) : normalized;
    }
  }

  return null;
}

function onlineVideoURL(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const url = new URL(raw);
    if (!["http:", "https:"].includes(url.protocol) || url.port || url.username || url.password ||
        !/(^|\.)(xhscdn|rednotecdn)\.com$/i.test(url.hostname)) return null;
    url.protocol = "https:";
    return url.href;
  } catch {
    return null;
  }
}

function videoPlayer(url) {
  const safeUrl = url.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  return `<video class="xhs-online-video" controls playsinline preload="metadata" src="${safeUrl}"></video>`;
}

function videoBlock(source, videoUrl, cover) {
  const original = `[小红书原文](<${source}>)`;
  const image = cover && (/^https?:\/\//i.test(cover)
    ? new URL(cover).href
    : encodeURI(cover).replace(/#/g, "%23"));
  if (!videoUrl) {
    const fallback = image ? `![Cover Image](<${image}>)` : "<!-- xhs-video -->";
    return `${fallback}\n\n${original}`;
  }
  const link = image ? ` · [封面](<${image}>)` : "";
  return `${videoPlayer(videoUrl)}\n\n${original}${link}`;
}

// Only replace a single importer-owned block, never an arbitrary link in the body.
function findVideoBlock(markdown) {
  const current = /^(<video class="xhs-online-video" [^\r\n>]*><\/video>|!\[Cover Image\]\(<([^>\r\n]+)>\)|<!-- xhs-video -->)\r?\n\r?\n\[小红书原文\]\(<([^>\r\n]+)>\)/gm;
  const legacy = /^\[!\[Cover Image\]\(([^\r\n]+?)\)\]\((https?:\/\/[^\r\n]+)\)(?:\r?\n\r?\n\[Video Link\]\(https?:\/\/[^\r\n]+\))?\r?$/gm;
  const matches = [...markdown.matchAll(current), ...markdown.matchAll(legacy)];
  if (matches.length !== 1) return null;
  const match = matches[0];
  const source = match[3] || match[2];
  if (!normalizeXHSURL(source)) return null;
  return {
    source,
    update(videoUrl) {
      const eol = markdown.includes("\r\n") ? "\r\n" : "\n";
      const from = match.index;
      if (match[3] && match[1].startsWith("<video")) {
        return markdown.slice(0, from) + videoPlayer(videoUrl) + markdown.slice(from + match[1].length);
      }
      const replacement = match[3]
        ? videoPlayer(videoUrl) + "\n\n[小红书原文](<" + source + ">)" + (match[2] ? ` · [封面](<${match[2]}>)` : "")
        : videoBlock(source, videoUrl, match[1]);
      const block = replacement.replace(/\n/g, eol);
      return markdown.slice(0, from) + block + markdown.slice(from + match[0].trimEnd().length);
    },
  };
}

function createFieldId() {
  return `field-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

function createDefaultFrontmatterFields() {
  return [
    {
      id: createFieldId(),
      key: "aliases",
      value: "",
      enabled: true,
      order: 0,
    },
    {
      id: createFieldId(),
      key: "created",
      value: "{{date}}",
      enabled: true,
      order: 1,
    },
    {
      id: createFieldId(),
      key: "tags",
      value: "- 类型/摘录\n- 状态/待加工",
      enabled: true,
      order: 2,
    },
    {
      id: createFieldId(),
      key: "上级概念",
      value: "",
      enabled: true,
      order: 3,
    },
  ];
}

function splitVaultPath(vaultPath) {
  if (!vaultPath || vaultPath === ".") {
    return [];
  }

  return vaultPath.split("/").filter(Boolean);
}

function getVaultDirname(vaultPath) {
  const parts = splitVaultPath(vaultPath);
  if (parts.length <= 1) {
    return "";
  }

  return parts.slice(0, -1).join("/");
}

function getVaultBasename(vaultPath) {
  const parts = splitVaultPath(vaultPath);
  return parts.length > 0 ? parts[parts.length - 1] : "";
}

function getRelativeVaultPath(fromDirectory, toPath) {
  const fromParts = splitVaultPath(fromDirectory);
  const toParts = splitVaultPath(toPath);

  let sharedIndex = 0;
  while (
    sharedIndex < fromParts.length &&
    sharedIndex < toParts.length &&
    fromParts[sharedIndex] === toParts[sharedIndex]
  ) {
    sharedIndex += 1;
  }

  const upSegments = new Array(fromParts.length - sharedIndex).fill("..");
  const downSegments = toParts.slice(sharedIndex);
  const segments = upSegments.concat(downSegments);

  return segments.length > 0 ? segments.join("/") : getVaultBasename(toPath);
}

class XiaohongshuImporterPlugin extends Plugin {
  async onload() {
    await this.loadSettings();

    this.addRibbonIcon("book", "Import Xiaohongshu note", async () => {
      const result = await this.promptForShareText();
      if (!result || !result.text) {
        return;
      }

      const url = extractXHSURL(result.text, true);
      if (!url) {
        new Notice("No valid Xiaohongshu URL found in the text.");
        return;
      }

      await this.importXHSNote(url, result.downloadMedia);
    });

    this.addCommand({
      id: "import",
      name: "Import Xiaohongshu note",
      callback: async () => {
        const result = await this.promptForShareText();
        if (!result || !result.text) {
          return;
        }

        const url = extractXHSURL(result.text, true);
        if (!url) {
          new Notice("No valid Xiaohongshu URL found in the text.");
          return;
        }

        await this.importXHSNote(url, result.downloadMedia);
      },
    });

    this.addCommand({
      id: "refresh-video",
      name: "刷新当前笔记的小红书视频",
      callback: () => this.refreshVideo(this.app.workspace.getActiveFile()),
    });

    this.registerMarkdownPostProcessor((el, ctx) => {
      for (const player of el.querySelectorAll("video.xhs-online-video")) {
        if (player.nextElementSibling?.classList.contains("xhs-refresh-video")) continue;
        const button = player.ownerDocument.createElement("button");
        button.className = "xhs-refresh-video";
        button.type = "button";
        button.textContent = "刷新视频";
        button.onclick = async () => {
          button.disabled = true;
          try {
            const result = await this.refreshVideo(this.app.vault.getAbstractFileByPath(ctx.sourcePath));
            if (result.ok && !result.changed) player.load();
          } finally {
            button.disabled = false;
          }
        };
        player.after(button);
      }
    });

    this.addSettingTab(new XiaohongshuSettingTab(this.app, this));
  }

  normalizeFrontmatterFields(fields) {
    const safeFields = Array.isArray(fields) && fields.length > 0 ? fields : createDefaultFrontmatterFields();

    return safeFields
      .map((field, index) => ({
        id: field?.id || createFieldId(),
        key: typeof field?.key === "string" ? field.key : "",
        value: typeof field?.value === "string" ? field.value : "",
        enabled: field?.enabled !== false,
        order: Number.isInteger(field?.order) ? field.order : index,
      }))
      .sort((left, right) => left.order - right.order)
      .map((field, index) => ({
        ...field,
        order: index,
      }));
  }

  async loadSettings() {
    const loadedSettings = (await this.loadData()) || {};
    let shouldSave = false;

    this.settings = Object.assign({}, DEFAULT_SETTINGS, loadedSettings);

    if (!Array.isArray(loadedSettings.frontmatterFields) || loadedSettings.frontmatterFields.length === 0) {
      this.settings.frontmatterFields = createDefaultFrontmatterFields();
      shouldSave = true;
    } else {
      const normalizedFields = this.normalizeFrontmatterFields(loadedSettings.frontmatterFields);
      this.settings.frontmatterFields = normalizedFields;

      const needsNormalization = normalizedFields.some((field, index) => {
        const originalField = loadedSettings.frontmatterFields[index] || {};
        return (
          field.id !== originalField.id ||
          field.order !== originalField.order ||
          field.key !== originalField.key ||
          field.value !== originalField.value ||
          field.enabled !== originalField.enabled
        );
      });

      shouldSave = shouldSave || needsNormalization;
    }

    if (typeof this.settings.noteFolder !== "string") {
      this.settings.noteFolder = DEFAULT_SETTINGS.noteFolder;
      shouldSave = true;
    }

    if (typeof this.settings.imageFolder !== "string") {
      this.settings.imageFolder = DEFAULT_SETTINGS.imageFolder;
      shouldSave = true;
    }

    if (typeof this.settings.downloadMedia !== "boolean") {
      this.settings.downloadMedia = DEFAULT_SETTINGS.downloadMedia;
      shouldSave = true;
    }

    if (shouldSave) {
      await this.saveSettings();
    }
  }

  async saveSettings() {
    this.settings.frontmatterFields = this.normalizeFrontmatterFields(this.settings.frontmatterFields);
    await this.saveData(this.settings);
  }

  async promptForShareText() {
    return new Promise((resolve) => {
      new XiaohongshuImportModal(this.app, this.settings, resolve).open();
    });
  }

  extractURL(text) {
    return extractXHSURL(text);
  }

  sanitizeFilename(text) {
    let sanitized = text.replace(/[^a-zA-Z0-9\u4e00-\u9fa5\s-_]/g, "").trim();
    sanitized = sanitized.replace(/\s+/g, "-");
    sanitized = sanitized.length > 0 ? sanitized : "Untitled";
    return sanitized.substring(0, 50);
  }

  sanitizeNoteFilename(text) {
    let sanitized = text.replace(/[/\\?%*:|"<>]/g, "-").trim();
    sanitized = sanitized.length > 0 ? sanitized : "Untitled";
    return sanitized.substring(0, 50);
  }

  async ensureFolder(folderPath) {
    const normalized = normalizePath(folderPath || "");
    if (!normalized) {
      return;
    }

    if (await this.app.vault.adapter.exists(normalized)) {
      return;
    }

    const parts = normalized.split("/");
    let current = "";
    for (const part of parts) {
      current = current ? `${current}/${part}` : part;
      if (!(await this.app.vault.adapter.exists(current))) {
        await this.app.vault.createFolder(current);
      }
    }
  }

  buildVaultFilePath(folderPath, fileNameWithExtension) {
    if (!folderPath || folderPath.trim() === "") {
      return normalizePath(fileNameWithExtension);
    }

    return normalizePath(`${folderPath}/${fileNameWithExtension}`);
  }

  async getUniqueFilePath(folderPath, baseName, extension) {
    let candidate = this.buildVaultFilePath(folderPath, `${baseName}.${extension}`);
    let counter = 1;

    while (await this.app.vault.adapter.exists(candidate)) {
      candidate = this.buildVaultFilePath(folderPath, `${baseName}-${counter}.${extension}`);
      counter += 1;
    }

    return candidate;
  }

  async getUniqueMediaPath(folderPath, baseName, extension) {
    let candidate = this.buildVaultFilePath(folderPath, `${baseName}.${extension}`);
    let counter = 1;

    while (await this.app.vault.adapter.exists(candidate)) {
      candidate = this.buildVaultFilePath(folderPath, `${baseName}-${counter}.${extension}`);
      counter += 1;
    }

    return candidate;
  }

  getExtensionFromUrl(url, fallbackExtension) {
    try {
      const parsed = new URL(url);
      const pathname = parsed.pathname || "";
      const match = pathname.match(/\.([a-zA-Z0-9]+)$/);
      return match ? match[1].toLowerCase() : fallbackExtension;
    } catch (_error) {
      return fallbackExtension;
    }
  }

  async downloadMediaFile(url, folderPath, filenameBase, fallbackExtension) {
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`HTTP error ${response.status}`);
      }

      const extension = this.getExtensionFromUrl(url, fallbackExtension);
      const targetPath = await this.getUniqueMediaPath(folderPath, filenameBase, extension);
      const bytes = await (await response.blob()).arrayBuffer();

      await this.app.vault.adapter.writeBinary(targetPath, bytes);
      return targetPath;
    } catch (error) {
      console.log(`Failed to download media from ${url}: ${error.message}`);
      new Notice(`Failed to download media: ${error.message}`);
      return url;
    }
  }

  toMarkdownAssetPath(vaultPath) {
    if (vaultPath.startsWith("http")) {
      return vaultPath;
    }

    return normalizePath(vaultPath);
  }

  buildPlaceholderContext({ title, source, date, videoUrl }) {
    return {
      date: date || "",
      title: title || "",
      source: source || "",
      videoUrl: videoUrl || "",
    };
  }

  replacePlaceholders(value, context) {
    return value.replace(/\{\{(date|title|source|videoUrl)\}\}/g, (_match, key) => context[key] || "");
  }

  buildFrontmatter(context) {
    const lines = ["---"];
    const fields = this.normalizeFrontmatterFields(this.settings.frontmatterFields).filter((field) => field.enabled);

    for (const field of fields) {
      const key = (field.key || "").trim();
      if (!key) {
        continue;
      }

      const resolvedValue = this.replacePlaceholders(field.value || "", context);
      if (resolvedValue.trim() === "") {
        lines.push(`${key}:`);
        continue;
      }

      if (resolvedValue.includes("\n")) {
        lines.push(`${key}:`);
        for (const line of resolvedValue.split("\n")) {
          lines.push(`  ${line}`);
        }
        continue;
      }

      lines.push(`${key}: ${resolvedValue}`);
    }

    lines.push("---");
    return `${lines.join("\n")}\n`;
  }

  async fetchXHSNote(source) {
    const url = normalizeXHSURL(source);
    if (!url) throw new Error("不支持的小红书笔记链接。");
    const parsed = new URL(url);
    const id = XHS_NOTE_HOSTS.has(parsed.hostname) ? parsed.pathname.split("/").filter(Boolean).pop() : null;
    for (const userAgent of [XHS_REQUEST_HEADERS["User-Agent"], XHS_MOBILE_USER_AGENT]) {
      const { text: html } = await requestUrl({
        url,
        headers: { ...XHS_REQUEST_HEADERS, "User-Agent": userAgent },
      });
      const note = this.getNoteDetail(html, id);
      if (note) return { html, note };
    }
    throw new Error("小红书页面未返回对应笔记，请检查原文链接是否仍然可用。");
  }

  async fetchVideoURL(source) {
    const { html, note } = await this.fetchXHSNote(source);
    const url = this.extractVideoUrl(html, note);
    if (!url) throw new Error("未取得可播放的小红书视频地址。");
    return url;
  }

  async refreshVideo(file) {
    try {
      if (file?.extension !== "md") throw new Error("请先打开一篇小红书视频笔记。");
      const vault = this.app.vault;
      const before = await vault.read(file);
      const block = findVideoBlock(before);
      if (!block) throw new Error("未找到唯一的小红书视频和原文链接。");
      const url = await this.fetchVideoURL(block.source);
      const updated = block.update(url);
      if (updated !== before) {
        await vault.process(file, (current) => {
          if (current !== before) throw new Error("笔记内容已变更，请重新刷新。");
          return updated;
        });
      }
      new Notice("小红书视频地址已刷新。");
      return { ok: true, changed: updated !== before };
    } catch (error) {
      new Notice(`视频刷新失败：${error.message}`);
      return { ok: false, error: error.message };
    }
  }

  async buildVideoMarkdown(source, videoUrl, image, downloadMedia, imageFolder, title) {
    let cover = image;
    if (cover && downloadMedia) {
      cover = this.toMarkdownAssetPath(
        await this.downloadMediaFile(cover, imageFolder, `${title}-cover`, "jpg"),
      );
    }
    if (!videoUrl) new Notice("未取得视频地址，已保留原文，可稍后运行刷新视频命令。");
    return videoBlock(source, videoUrl, cover) + "\n\n";
  }

  async importXHSNote(url, downloadMedia) {
    try {
      const { html, note } = await this.fetchXHSNote(url);

      const title = this.extractTitle(html, note);
      const videoUrl = this.extractVideoUrl(html, note);
      const images = this.extractImages(html, note);
      const content = this.extractContent(html, note);
      const isVideo = this.isVideoNote(html, note) || Boolean(videoUrl);
      return await this.saveImportedNote({
        sourceUrl: url, title, content, images, isVideo, videoUrl,
        tags: this.extractTags(content), downloadMedia, openFile: true,
      });
    } catch (error) {
      console.log(`Failed to import note: ${error.message}`);
      new Notice(`Failed to import note: ${error.message}`);
    }
  }

  /**
   * Import a note whose content was already fetched from the logged-in
   * Xiaohongshu page (for example by OpenCLI). This uses the same folder,
   * frontmatter, media and markdown settings as the regular link importer.
   *
   * Expected payload shape:
   * { url, title, content, images: string[], has_video, video?, tags? }
   */
  async importPrefetchedNote(payload, downloadMedia = this.settings.downloadMedia, openFile = true) {
    try {
      if (!payload || typeof payload !== "object") {
        throw new Error("Prefetched note payload must be an object.");
      }

      const sourceUrl = typeof payload.url === "string" ? payload.url.trim() : "";
      if (!normalizeXHSURL(sourceUrl) || /[<>\r\n]/.test(sourceUrl)) {
        throw new Error("Missing or invalid Xiaohongshu source URL.");
      }

      const title =
        typeof payload.title === "string" && payload.title.trim()
          ? payload.title.trim()
          : "Untitled Xiaohongshu Note";
      const content =
        typeof payload.content === "string" && payload.content.trim()
          ? payload.content.trim()
          : "Content not found";
      const images = Array.isArray(payload.images)
        ? payload.images.filter((imageUrl) => typeof imageUrl === "string" && imageUrl.startsWith("http"))
        : [];
      const rawVideoUrl =
        typeof payload.video === "string" && payload.video.trim()
          ? payload.video
          : typeof payload.videoUrl === "string" && payload.videoUrl.trim()
            ? payload.videoUrl
            : "";
      let videoUrl = onlineVideoURL(rawVideoUrl);
      const isVideo = payload.has_video === true || payload.hasVideo === true || Boolean(rawVideoUrl);
      if (isVideo && !videoUrl) {
        // A prefetched clip may include only the cover and original link.
        videoUrl = await this.fetchVideoURL(sourceUrl).catch(() => null);
      }

      const contentTags = this.extractTags(content);
      const payloadTags = Array.isArray(payload.tags)
        ? payload.tags
        : typeof payload.tags === "string"
          ? payload.tags.split(/[\s,，]+/)
          : [];
      const tags = [
        ...new Set(
          [...contentTags, ...payloadTags]
            .map((tag) => String(tag).replace(/^#/, "").trim())
            .filter(Boolean),
        ),
      ];

      return await this.saveImportedNote({
        sourceUrl, title, content, images, isVideo, videoUrl, tags, downloadMedia, openFile,
      });
    } catch (error) {
      console.log(`Failed to import prefetched note: ${error.message}`);
      new Notice(`Failed to import prefetched note: ${error.message}`);
      return { ok: false, error: error.message };
    }
  }

  async saveImportedNote({ sourceUrl, title, content, images, isVideo, videoUrl, tags, downloadMedia, openFile }) {
    const today = new Date().toISOString().split("T")[0];
    const noteFolder = (this.settings.noteFolder || "").trim();
    const imageFolder = (this.settings.imageFolder || "").trim();
    await this.ensureFolder(noteFolder);
    if (downloadMedia) {
      await this.ensureFolder(imageFolder);
    }

    const sanitizedTitle = this.sanitizeFilename(title);
    const noteBaseName = this.sanitizeNoteFilename(isVideo ? `[V]${title}` : title);
    const notePath = await this.getUniqueFilePath(noteFolder, noteBaseName, "md");
    const frontmatterContext = this.buildPlaceholderContext({
      title,
      source: sourceUrl,
      date: today,
      videoUrl,
    });

    let markdown = `${this.buildFrontmatter(frontmatterContext)}# ${title}\n\n`;

    if (isVideo) {
      markdown += await this.buildVideoMarkdown(sourceUrl, videoUrl, images[0], downloadMedia, imageFolder, sanitizedTitle);

      const cleanedContent = content.replace(/#\S+/g, "").trim();
      markdown += `${cleanedContent.split("\n").join("\n")}\n\n`;

      if (tags.length > 0) {
        markdown += "```\n";
        markdown += tags.map((tag) => `#${tag}`).join(" ");
        markdown += "\n```\n";
      }
    } else {
      let localImagePaths = [];
      if (images.length > 0) {
        if (downloadMedia) {
          for (let index = 0; index < images.length; index += 1) {
            const downloadedImage = await this.downloadMediaFile(
              images[index],
              imageFolder,
              `${sanitizedTitle}-${index}`,
              "jpg",
            );
            localImagePaths.push(this.toMarkdownAssetPath(downloadedImage));
          }
        } else {
          localImagePaths = images;
        }

        markdown += `![Cover Image](${localImagePaths[0]})\n\n`;
      }

      const cleanedContent = content.replace(/#[^#\s]*(?:\s+#[^#\s]*)*\s*/g, "").trim();
      markdown += `${cleanedContent.split("\n").join("\n")}\n\n`;

      if (tags.length > 0) {
        markdown += "```\n";
        markdown += tags.map((tag) => `#${tag}`).join(" ");
        markdown += "\n```\n\n";
      }

      if (localImagePaths.length > 0) {
        markdown += `${localImagePaths.map((assetPath) => `![Image](${assetPath})`).join("\n")}\n`;
      }
    }

    const createdFile = await this.app.vault.create(notePath, markdown);
    if (openFile) {
      await this.app.workspace.getLeaf(true).openFile(createdFile);
    }
    await this.saveSettings();
    new Notice(`Imported Xiaohongshu note as ${notePath}`);
    return { ok: true, path: notePath, title };
  }

  extractTitle(html, note = this.getNoteDetail(html)) {
    const noteTitle = typeof note?.title === "string" ? note.title.trim() : "";
    if (noteTitle) {
      return noteTitle;
    }

    const match = html.match(/<title>(.*?)<\/title>/);
    return match ? match[1].replace(" - 小红书", "") : "Untitled Xiaohongshu Note";
  }

  parseInitialState(html) {
    const match = html.match(/window\.__INITIAL_STATE__\s*=\s*(.*?)<\/script>/s);
    if (!match) {
      return null;
    }

    try {
      // Normalize known JavaScript literals without touching quoted note text.
      const json = match[1].trim().replace(/;$/, "").replace(
        /"(?:\\[\s\S]|[^"\\])*"|\bundefined\b|\bnew\s+Set\s*\(\s*\[\s*\]\s*\)/g,
        (token) => token.startsWith('"') ? token : token === "undefined" ? "null" : "[]",
      );
      return JSON.parse(json);
    } catch (error) {
      console.log(`Failed to parse initial state: ${error.message}`);
      return null;
    }
  }

  getNoteDetail(html, expectedId) {
    const state = this.parseInitialState(html);
    const entries = Object.entries(state?.note?.noteDetailMap || {});
    // The mobile page keeps its single note here instead of in noteDetailMap.
    const mobileNote = state?.noteData?.data?.noteData;
    if (mobileNote?.noteId) entries.push([mobileNote.noteId, { note: mobileNote }]);

    for (const [id, entry] of entries) {
      const note = entry?.note;
      if (note && (!expectedId || (note.noteId || id) === expectedId)) return note;
    }
    return null;
  }

  extractImages(html, note = this.getNoteDetail(html)) {
    if (!note?.imageList) {
      return [];
    }

    return note.imageList
      .map((image) => image.urlDefault || image.url || "")
      .filter((imageUrl) => imageUrl && imageUrl.startsWith("http"));
  }

  extractVideoUrl(html, note = this.getNoteDetail(html)) {
    const video = note?.video;

    if (!video?.media?.stream) {
      return null;
    }

    for (const codec of ["h264", "h265"]) {
      for (const stream of video.media.stream[codec] || []) {
        const url = onlineVideoURL(stream?.masterUrl);
        if (url) return url;
      }
    }

    return null;
  }

  extractContent(html, note = this.getNoteDetail(html)) {
    const htmlMatch = html.match(/<div id="detail-desc" class="desc">([\s\S]*?)<\/div>/);
    if (htmlMatch) {
      return (
        htmlMatch[1]
          .replace(/<[^>]+>/g, "")
          .replace(/\[话题\]/g, "")
          .replace(/\[[^\]]+\]/g, "")
          .trim() || "Content not found"
      );
    }

    if (!note?.desc) {
      return "Content not found";
    }

    return (
      note.desc
        .replace(/\[话题\]/g, "")
        .replace(/\[[^\]]+\]/g, "")
        .trim() || "Content not found"
    );
  }

  isVideoNote(html, note = this.getNoteDetail(html)) {
    return note?.type === "video";
  }

  extractTags(text) {
    return (text.match(/#\S+/g) || []).map((tag) => tag.replace("#", "").trim());
  }
}

class XiaohongshuSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  async moveField(index, direction) {
    const fields = this.plugin.normalizeFrontmatterFields(this.plugin.settings.frontmatterFields);
    const targetIndex = index + direction;

    if (targetIndex < 0 || targetIndex >= fields.length) {
      return;
    }

    [fields[index], fields[targetIndex]] = [fields[targetIndex], fields[index]];
    this.plugin.settings.frontmatterFields = fields.map((field, order) => ({
      ...field,
      order,
    }));

    await this.plugin.saveSettings();
    this.display();
  }

  async deleteField(index) {
    const fields = this.plugin.normalizeFrontmatterFields(this.plugin.settings.frontmatterFields);
    fields.splice(index, 1);
    this.plugin.settings.frontmatterFields = fields.map((field, order) => ({
      ...field,
      order,
    }));
    await this.plugin.saveSettings();
    this.display();
  }

  display() {
    const { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl)
      .setName("Default note folder")
      .setDesc("Imported notes will use this folder by default.")
      .addText((text) =>
        text.setPlaceholder("00.收集箱").setValue(this.plugin.settings.noteFolder).onChange(async (value) => {
          this.plugin.settings.noteFolder = value.trim();
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName("Default image folder")
      .setDesc("Downloaded images will use this folder by default.")
      .addText((text) =>
        text.setPlaceholder("附件/XHS").setValue(this.plugin.settings.imageFolder).onChange(async (value) => {
          this.plugin.settings.imageFolder = value.trim();
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName("Download images")
      .setDesc("Images can be saved locally. Videos always stream online and are never saved to the vault.")
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.downloadMedia).onChange(async (value) => {
          this.plugin.settings.downloadMedia = value;
          await this.plugin.saveSettings();
        }),
      );

    containerEl.createEl("h3", { text: "Frontmatter Fields" });
    containerEl.createEl("p", {
      text: "Supported placeholders: {{date}}, {{title}}, {{source}}, {{videoUrl}}.",
      cls: "xhs-frontmatter-hint",
    });

    const fields = this.plugin.normalizeFrontmatterFields(this.plugin.settings.frontmatterFields);
    fields.forEach((field, index) => {
      const fieldContainer = containerEl.createDiv({ cls: "xhs-field-setting" });

      new Setting(fieldContainer)
        .setName(`Field ${index + 1}`)
        .setDesc("Edit the field key, enable state, and order.")
        .addText((text) =>
          text.setPlaceholder("Field key").setValue(field.key).onChange(async (value) => {
            this.plugin.settings.frontmatterFields[index].key = value.trim();
            await this.plugin.saveSettings();
          }),
        )
        .addToggle((toggle) =>
          toggle.setTooltip("Enable field").setValue(field.enabled).onChange(async (value) => {
            this.plugin.settings.frontmatterFields[index].enabled = value;
            await this.plugin.saveSettings();
          }),
        )
        .addButton((button) =>
          button.setIcon("arrow-up").setTooltip("Move up").setDisabled(index === 0).onClick(async () => {
            await this.moveField(index, -1);
          }),
        )
        .addButton((button) =>
          button
            .setIcon("arrow-down")
            .setTooltip("Move down")
            .setDisabled(index === fields.length - 1)
            .onClick(async () => {
              await this.moveField(index, 1);
            }),
        )
        .addButton((button) =>
          button.setButtonText("Remove").setWarning().onClick(async () => {
            await this.deleteField(index);
          }),
        );

      const valueWrapper = fieldContainer.createDiv({ cls: "xhs-field-value-wrapper" });
      valueWrapper.createEl("label", {
        text: "Default value (raw YAML value, multiline supported)",
        cls: "xhs-field-value-label",
      });

      const textarea = valueWrapper.createEl("textarea", { cls: "xhs-field-value" });
      textarea.value = field.value;
      textarea.rows = Math.max(3, field.value.split("\n").length + 1);
      textarea.addEventListener("change", async () => {
        this.plugin.settings.frontmatterFields[index].value = textarea.value;
        await this.plugin.saveSettings();
      });
    });

    new Setting(containerEl).addButton((button) =>
      button.setButtonText("Add field").onClick(async () => {
        this.plugin.settings.frontmatterFields.push({
          id: createFieldId(),
          key: "newField",
          value: "",
          enabled: true,
          order: this.plugin.settings.frontmatterFields.length,
        });
        await this.plugin.saveSettings();
        this.display();
      }),
    );
  }
}

class XiaohongshuImportModal extends Modal {
  constructor(app, settings, onSubmit) {
    super(app);
    this.settings = settings;
    this.onSubmit = onSubmit;
    this.result = null;
    this.downloadMedia = settings.downloadMedia;
  }

  onOpen() {
    const { contentEl } = this;

    contentEl.addClass("xhs-modal-content");
    contentEl.createEl("h2", { text: "Import Xiaohongshu note" });

    const textRow = contentEl.createEl("div", { cls: "xhs-modal-row" });
    textRow.createEl("p", { text: "Paste the share text below:" });
    const textarea = textRow.createEl("textarea", {
      cls: "xhs-modal-textarea",
      attr: {
        placeholder: "e.g., 64 不叫小黄了发布了一篇小红书笔记...",
      },
    });

    const toggleWrapper = contentEl
      .createEl("div", { cls: ["xhs-modal-row", "xhs-download-row"] })
      .createEl("div", { cls: "xhs-download-wrapper" });

    const checkboxId = "download-media-checkbox";
    const checkbox = toggleWrapper.createEl("input", {
      attr: { type: "checkbox", id: checkboxId },
    });
    checkbox.checked = this.downloadMedia;
    checkbox.addEventListener("change", () => {
      this.downloadMedia = checkbox.checked;
    });

    toggleWrapper.createEl("label", {
      text: "Download images locally for this import",
      cls: "xhs-download-label",
      attr: { for: checkboxId },
    });

    contentEl
      .createEl("div", { cls: ["xhs-modal-row", "xhs-button-row"] })
      .createEl("button", { text: "Import", cls: "xhs-submit-button" })
      .addEventListener("click", () => {
        this.result = {
          text: textarea.value.trim(),
          downloadMedia: this.downloadMedia,
        };
        this.close();
      });

    textarea.addEventListener("keypress", (event) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        this.result = {
          text: textarea.value.trim(),
          downloadMedia: this.downloadMedia,
        };
        this.close();
      }
    });
  }

  onClose() {
    this.onSubmit(this.result);
  }
}

module.exports = {
  default: XiaohongshuImporterPlugin,
  __test: {
    XHS_REQUEST_HEADERS,
    cleanURLCandidate,
    extractXHSURL,
    normalizeXHSURL,
  },
};
