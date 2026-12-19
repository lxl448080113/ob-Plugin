# Release Notes

## Xiaohongshu Importer Plus 1.0.4

- Fixes “Xiaohongshu returned no note data” for valid notes when the page includes an empty JavaScript Set. Note text is preserved as written; unavailable pages are still rejected.
- 修复部分可正常打开的笔记误报“没有笔记数据”的问题。无需修改现有设置或重新创建笔记。
- To update manually, replace only `main.js`, `manifest.json`, and `styles.css` in the plugin folder, then reload the plugin. Keep your existing `data.json`.

## Xiaohongshu Importer Plus 1.0.3

Patch release restoring mobile share-link imports after Xiaohongshu began generating `xhslink.cn` links.

### Fixes

- Added support for `xhslink.cn` and historical `xhslink.com` short-link formats
- Upgraded short links to HTTPS before requesting them for mobile platform compatibility
- Preserved `xsec_token` and other note query parameters during URL normalization
- Added exact-host validation and safer handling of punctuation and invisible characters in share text
- Requested the desktop page representation so structured note data remains available on mobile
- Preferred structured note titles and stopped imports when Xiaohongshu returns no note data

### Validation

- Added regression tests for desktop URLs, mobile share text, short-link variants, and lookalike hosts
- Verified the reported desktop and mobile links resolve to the same note with the expected title, content, and images

### Release assets

- `main.js`
- `manifest.json`
- `styles.css`

## Xiaohongshu Importer Plus 1.0.1

Patch release for image link stability after moving notes.

### Fixes

- Changed imported image links to use vault-absolute paths instead of relative paths
- Prevented imported image references from breaking after moving notes to a different folder

### Release assets

- `main.js`
- `manifest.json`
- `styles.css`

## Xiaohongshu Importer Plus 1.0.0

First public release of the customized Xiaohongshu importer for Obsidian.

### Highlights

- Added configurable default note and image folders
- Added configurable frontmatter field list with ordering and enable/disable controls
- Added frontmatter placeholders: `{{date}}`, `{{title}}`, `{{source}}`, `{{videoUrl}}`
- Keep video imports as remote links instead of downloading video files
- Improved image link handling for notes and attachments stored in different folders
- Prepared release metadata and repository structure for GitHub distribution

### Release assets

- `main.js`
- `manifest.json`
- `styles.css`
