const assert = require("node:assert/strict");
const Module = require("node:module");
const test = require("node:test");

const originalLoad = Module._load;

class ObsidianComponent {}

const obsidianStub = {
  Modal: ObsidianComponent,
  Notice: ObsidianComponent,
  Plugin: ObsidianComponent,
  PluginSettingTab: ObsidianComponent,
  Setting: ObsidianComponent,
  normalizePath: (value) => value,
  requestUrl: async () => {
    throw new Error("requestUrl is not available in unit tests");
  },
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
