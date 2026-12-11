# Site Memo

[中文说明](README.zh.md)

![打开网站，就看到备忘](promo/cover.png)

Site Memo is a Chrome extension for plain-text notes grouped by the website you have open. Notes for the current site show up together, and you can add your own tags to filter them. Selected text can be saved from the right-click menu. Everything stays in local storage on your device, and you can export your notes to a file or import them back.

The name inside Chrome is 备忘录. Chrome 116 or later is required.

## Install

1. Download this repository and unzip it.
2. Open `chrome://extensions`.
3. Turn on Developer mode.
4. Choose **Load unpacked** and select the folder that contains `manifest.json`.

Dragging the zip onto that page does not install the extension. After it loads, Chrome may say the extension is running from developer mode. That notice can be dismissed.

Each browser profile starts with an empty set of notes.

## Use

Click the toolbar icon to open the popup, or open the same list in the side panel.

- **当前网站** shows notes for the site you are on. **全部** shows every note, with the current site first.
- `www.example.com` and `example.com` are treated as the same site. A port is kept for addresses such as `localhost:3000`.
- New Tab, `chrome://`, and `file://` pages cannot be grouped. The popup says **此页面不能归类**.
- Add tags and use them as filters. Search matches the title, body, site, and tags.
- On an `http` or `https` page, select text and choose **存为备忘**. The note is filed under that site. Its title is the page title, and the body is the text you selected.
- Web addresses in the body are listed under the text. Click one to open it in a new tab.
- The toolbar badge shows how many notes belong to the open site.
- **导出** downloads every note as a JSON file. **导入** adds notes from a file. If the same note already exists, the copy with the later edit is kept.

Copy from the list copies the body only. Notes are removed from this device when the extension is removed.

## Privacy

Notes, tags, and site names are stored with `chrome.storage.local`. Nothing is uploaded. The `tabs` permission is used to read the hostname of the open tab so notes can be matched and the badge can be updated. The extension does not keep a browsing history.

See the [privacy policy](PRIVACY.md).

## Development

```bash
node --test lib/model.test.js
```
