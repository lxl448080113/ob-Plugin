const assert = require("node:assert/strict");
const Module = require("node:module");
const test = require("node:test");

const originalLoad = Module._load;

class ObsidianComponent {}

let respond = async () => {
  throw new Error("requestUrl is not available in unit tests");
};

const obsidianStub = {
  Modal: ObsidianComponent,
  Notice: ObsidianComponent,
  Plugin: ObsidianComponent,
  PluginSettingTab: ObsidianComponent,
  Setting: ObsidianComponent,
  normalizePath: (value) => value,
  requestUrl: (request) => respond(request),
};

Module._load = function loadWithObsidianStub(request, parent, isMain) {
  if (request === "obsidian") {
    return obsidianStub;
  }

  return originalLoad.call(this, request, parent, isMain);
};

const pluginModule = require("../main.js");
Module._load = originalLoad;

const XiaohongshuImporterPlugin = pluginModule.default;
const { XHS_REQUEST_HEADERS, extractXHSURL, normalizeXHSURL } = pluginModule.__test;

test("extracts and upgrades the current xhslink.cn mobile share text", () => {
  const shareText =
    "女孩儿🎀 粉系酷 girl 的奇妙世界💖﻿﻿ ﻿﻿ ﻿﻿ ﻿ http://xhslink.cn/o/5QtgGEixi0g \n" +
    "【小红书】笔记已就绪，复制后即可查看~";

  assert.equal(extractXHSURL(shareText), "https://xhslink.cn/o/5QtgGEixi0g");
});

test("preserves the note id and xsec parameters from a desktop URL", () => {
  const source =
    "https://www.xiaohongshu.com/explore/68479d860000000022024d82?" +
    "xsec_token=AB39l9sF2Y7XzM7U7tYQovQYGdtDdeyXiyskOPePyY_DU=&xsec_source=pc_collect";
  const result = new URL(extractXHSURL(source));

  assert.equal(result.origin, "https://www.xiaohongshu.com");
  assert.equal(result.pathname, "/discovery/item/68479d860000000022024d82");
  assert.equal(
    result.searchParams.get("xsec_token"),
    "AB39l9sF2Y7XzM7U7tYQovQYGdtDdeyXiyskOPePyY_DU=",
  );
  assert.equal(result.searchParams.get("xsec_source"), "pc_collect");
});

test("supports current and historical short-link hosts, protocols, and path prefixes", () => {
  const cases = [
    ["http://xhslink.com/a/qsoHVeD0Liw1", "https://xhslink.com/a/qsoHVeD0Liw1"],
    ["https://xhslink.com/m/4TTZOsqnDUp", "https://xhslink.com/m/4TTZOsqnDUp"],
    ["http://xhslink.cn/o/5QtgGEixi0g", "https://xhslink.cn/o/5QtgGEixi0g"],
    ["https://xhslink.cn/m/8phUFhUfqhw", "https://xhslink.cn/m/8phUFhUfqhw"],
  ];

  for (const [input, expected] of cases) {
    assert.equal(normalizeXHSURL(input), expected);
  }
});

test("cleans share-text punctuation and invisible characters around URLs", () => {
  assert.equal(
    extractXHSURL("复制链接：http://xhslink.cn/o/5QtgGEixi0g，立即查看"),
    "https://xhslink.cn/o/5QtgGEixi0g",
  );
  assert.equal(
    extractXHSURL("http://xhslink.cn/o/5QtgGEixi0g\u200B立即查看"),
    "https://xhslink.cn/o/5QtgGEixi0g",
  );
});

test("skips unrelated URLs and accepts supported direct-note routes", () => {
  const text =
    "帮助页 https://example.com/help 笔记 " +
    "https://xiaohongshu.com/search_result/68479d860000000022024d82?xsec_token=token";
  const result = new URL(extractXHSURL(text));

  assert.equal(result.hostname, "www.xiaohongshu.com");
  assert.equal(result.pathname, "/search_result/68479d860000000022024d82");
  assert.equal(result.searchParams.get("xsec_token"), "token");
});

test("rejects lookalike hosts, credentials, custom ports, and incomplete short links", () => {
  const rejected = [
    "https://xhslink.cn.evil.example/o/code",
    "https://user@xhslink.cn/o/code",
    "https://xhslink.cn:8443/o/code",
    "https://xhslink.cn/",
    "https://xhslink.cn/o",
    "https://www.xiaohongshu.com/user/profile/123",
  ];

  for (const input of rejected) {
    assert.equal(normalizeXHSURL(input), null);
  }
});

test("uses structured note data for mobile-safe title and media parsing", () => {
  const note = {
    title: "女孩儿🎀",
    desc: "正文内容 #粉色 #酷女孩",
    type: "normal",
    imageList: [{ urlDefault: "https://sns-img.example/1.jpg" }],
  };
  const state = JSON.stringify({
    note: {
      noteDetailMap: {
        empty: {},
        "68479d860000000022024d82": { note },
      },
    },
  });
  const html = `<html><title>小红书</title><script>window.__INITIAL_STATE__=${state}</script></html>`;
  const plugin = new XiaohongshuImporterPlugin();

  assert.deepEqual(plugin.getNoteDetail(html), note);
  assert.equal(plugin.extractTitle(html), "女孩儿🎀");
  assert.deepEqual(plugin.extractImages(html), ["https://sns-img.example/1.jpg"]);
  assert.equal(plugin.extractContent(html), "正文内容 #粉色 #酷女孩");
  assert.equal(plugin.isVideoNote(html), false);
});

test("requests a desktop representation so note data is available on mobile", () => {
  assert.match(XHS_REQUEST_HEADERS["User-Agent"], /Macintosh/);
  assert.doesNotMatch(XHS_REQUEST_HEADERS["User-Agent"], /Mobile/);
  assert.match(XHS_REQUEST_HEADERS.Accept, /text\/html/);
});

test("reads notes when unrelated state contains empty sets and undefined", () => {
  const plugin = new XiaohongshuImporterPlugin();
  const note = {
    title: 'The literal "undefined"',
    desc: 'Keep new Set([]), a backslash \\ and "quoted undefined" unchanged.',
    imageList: [{ urlDefault: "https://images.example/cover.jpg" }],
  };
  const state = `{"note":{"noteDetailMap":{"id":{"note":${JSON.stringify(note)}}}},"pendingNoteIds":new Set([]),"optional":undefined}`;
  const html = `<script>window.__INITIAL_STATE__ = ${state}; </script>`;
  assert.deepEqual(plugin.getNoteDetail(html), note);
  assert.deepEqual(plugin.parseInitialState(html).pendingNoteIds, []);
  assert.equal(plugin.parseInitialState(html).optional, null);
});

test("a page without note data still cannot be imported", () => {
  const plugin = new XiaohongshuImporterPlugin();
  assert.equal(plugin.getNoteDetail("<title>Page not found</title>"), null);
  assert.equal(plugin.getNoteDetail("<script>window.__INITIAL_STATE__={}</script>"), null);
});

const source = "https://www.xiaohongshu.com/user/profile/abc/123?xsec_token=sample&xsec_source=pc";
const stream = "http://video.xhscdn.com/a.mp4?first=1&second=2";
const file = { extension: "md", path: "sample.md" };

function videoFixture(text = "") {
  const plugin = new XiaohongshuImporterPlugin();
  const state = { text, downloads: [], writes: 0 };
  plugin.settings = { frontmatterFields: [{ key: "source", value: "{{source}}" }] };
  plugin.saveSettings = async () => {};
  plugin.downloadMediaFile = async (url) => {
    state.downloads.push(url);
    return "images/my cover.jpg";
  };
  plugin.app = {
    vault: {
      adapter: { exists: async () => false },
      create: async (path, data) => { state.text = data; return file; },
      read: async () => state.text,
      process: async (target, fn) => {
        assert.equal(target, file);
        state.text = fn(state.text);
        state.writes++;
      },
    },
    workspace: { getLeaf: () => ({ openFile: async () => {} }) },
  };
  return { plugin, state };
}

test("accepts a note under an author profile, not a profile alone", () => {
  assert.equal(extractXHSURL("share " + source), source);
  assert.equal(extractXHSURL("https://www.xiaohongshu.com/user/profile/abc"), null);
  const { plugin } = videoFixture();
  const data = { note: { noteDetailMap: { abc: { note: { noteId: "other" } }, "123": { note: { noteId: "123" } } } } };
  const html = "<script>window.__INITIAL_STATE__=" + JSON.stringify(data) + "</script>";
  assert.equal(plugin.getNoteDetail(html, "123").noteId, "123");
  assert.equal(plugin.getNoteDetail(html, "abc"), null);
});

test("streams over HTTPS, keeps the original link and only downloads the cover", async () => {
  const { plugin, state } = videoFixture();
  const cover = "https://images.example/cover.jpg";
  const h264 = [{ masterUrl: "https://xhscdn.com.example/bad.mp4" }, { masterUrl: stream }];
  const note = { title: "clip", type: "video", desc: "body", imageList: [{ urlDefault: cover }],
    video: { media: { stream: { h264 } } } };
  plugin.fetchXHSNote = async () => ({ html: "", note });
  await plugin.importXHSNote(source, true);
  assert.deepEqual(state.downloads, [cover]);
  assert.ok(state.text.includes('src="https://video.xhscdn.com/a.mp4?first=1&amp;second=2"'));
  assert.ok(state.text.includes("[小红书原文](<" + source + ">)"));
  assert.match(state.text, /my%20cover.jpg/);
  assert.doesNotMatch(state.text, /autoplay|bad\.mp4/);
});

test("prefetched notes can fetch a missing stream or retry from the placeholder", async () => {
  const { plugin, state } = videoFixture();
  plugin.fetchVideoURL = async () => { throw new Error("offline"); };
  await plugin.importPrefetchedNote({ url: source, has_video: true, content: "kept" }, false, false);
  assert.ok(state.text.includes(source));
  assert.doesNotMatch(state.text, /<video/);
  plugin.fetchVideoURL = async () => "https://video.xhscdn.com/new.mp4";
  assert.equal((await plugin.refreshVideo(file)).changed, true);
  assert.match(state.text, /new\.mp4/);
  assert.match(state.text, /kept/);
  assert.equal((await plugin.refreshVideo(file)).changed, false);
  assert.equal(state.writes, 1);
});

test("upgrades a single legacy cover and preserves surrounding CRLF text", async () => {
  const cover = "[![Cover Image](img.jpg)](" + source + ")";
  const { plugin, state } = videoFixture("top\r\n" + cover + "\r\n\r\n[Video Link](" + stream + ")\r\nbody");
  plugin.fetchVideoURL = async () => "https://video.xhscdn.com/new.mp4";
  assert.equal((await plugin.refreshVideo(file)).ok, true);
  assert.match(state.text, /^top\r\n<video /);
  assert.ok(state.text.endsWith("[封面](<img.jpg>)\r\nbody"));
  assert.doesNotMatch(state.text, /Video Link/);
  state.text += "\r\n" + cover;
  assert.equal((await plugin.refreshVideo(file)).ok, false);
  assert.equal(state.writes, 1);
});

test("refresh does not overwrite a failed request or concurrent edits", async () => {
  const before = "[![Cover Image](img.jpg)](" + source + ")";
  const { plugin, state } = videoFixture(before);
  plugin.fetchVideoURL = async () => { throw new Error("offline"); };
  assert.equal((await plugin.refreshVideo(file)).ok, false);
  assert.equal(state.text, before);
  plugin.fetchVideoURL = async () => {
    state.text += "\nedit";
    return "https://video.xhscdn.com/new.mp4";
  };
  assert.equal((await plugin.refreshVideo(file)).ok, false);
  assert.equal(state.text, before + "\nedit");
  assert.equal(state.writes, 0);
});

test("normal image imports do not create a video player", async () => {
  const { plugin, state } = videoFixture();
  const note = { title: "test", desc: "ordinary text", type: "normal",
    imageList: [{ urlDefault: "https://images.example/photo.jpg" }] };
  plugin.fetchXHSNote = async () => ({ html: "", note });
  await plugin.importXHSNote(source, false);
  assert.match(state.text, /ordinary text/);
  assert.match(state.text, /photo\.jpg/);
  assert.doesNotMatch(state.text, /<video/);
});

test("accepts rednote.com note links but not lookalike hosts", () => {
  const link = "https://www.rednote.com/discovery/item/123?xsec_token=sample";
  assert.equal(extractXHSURL(`share ${link}`), "https://www.xiaohongshu.com/discovery/item/123?xsec_token=sample");
  assert.equal(extractXHSURL(link, true), link);
  assert.equal(normalizeXHSURL("https://rednote.com.evil.example/explore/123"), null);
});

test("falls back to the mobile page when the desktop page withholds the note", async (t) => {
  const original = respond;
  t.after(() => { respond = original; });
  const agents = [];
  const note = {
    noteId: "123", title: "t", desc: "d", type: "video",
    imageList: [{ url: "http://sns-web-i10.rednotecdn.com/1.jpg" }],
    video: { media: { stream: { h264: [{ masterUrl: "http://sns-v14.rednotecdn.com/a.mp4?sign=1" }] } } },
  };
  const page = (state) => ({ text: `<script>window.__INITIAL_STATE__=${JSON.stringify(state)}</script>` });
  respond = async ({ headers }) => {
    agents.push(headers["User-Agent"]);
    return agents.length === 1
      ? page({ note: { noteDetailMap: { undefined: { note: {} } } } })
      : page({ noteData: { data: { noteData: note } } });
  };
  const { plugin } = videoFixture();
  const result = await plugin.fetchXHSNote("https://www.rednote.com/explore/123");
  assert.deepEqual(result.note, note);
  assert.match(agents[0], /Macintosh/);
  assert.match(agents[1], /iPhone/);
  assert.deepEqual(plugin.extractImages(result.html, result.note), [note.imageList[0].url]);
  assert.equal(plugin.extractVideoUrl(result.html, result.note), "https://sns-v14.rednotecdn.com/a.mp4?sign=1");
});
