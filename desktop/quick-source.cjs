const https = require("node:https");
const os = require("node:os");
const dns = require("node:dns");
const fs = require("node:fs/promises");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const ip = require("ipaddr.js");
const { parse } = require("parse5");
const { scan, redact } = require("./core.cjs");

function website(raw) {
  let url;
  try {
    const value = raw.trim();
    if (!value || /[\s\\]/.test(value) || value.length > 2048) throw Error();
    url = new URL(value.includes("://") ? value : "https://" + value);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.port ||
      url.username ||
      url.password ||
      !url.hostname.includes(".") ||
      ip.isValid(url.hostname) ||
      /\.(localhost|local|internal|home|lan)\.?$|\.$/i.test(url.hostname)
    )
      throw Error();
  } catch {
    throw Error("请输入公开的网站地址，例如 https://example.com");
  }
  url.protocol = "https:";
  url.hash = url.search = "";
  return url;
}

// macOS DNS proxies sometimes synthesize 198.18/15 answers. Only accept
// these for HTTPS domain names when the matching tunnel is actually active.
const proxyRange = /^198\.1[89]\./;
function allowedAddress(address, interfaces = os.networkInterfaces) {
  const addr = ip.parse(address);
  if (proxyRange.test(address)) {
    const devices = Object.entries(interfaces());
    return (
      !devices.some(([, list]) => list.some((x) => x.address === address)) &&
      devices.some(
        ([name, list]) =>
          /^utun\d+$/.test(name) &&
          list.some((x) => proxyRange.test(x.address)),
      )
    );
  }
  return (
    addr.range() === "unicast" &&
    (addr.kind() === "ipv4" || addr.match(ip.parse("2000::"), 3))
  );
}
// Pin the connection to the addresses checked here, including on every redirect.
function publicLookup(host, options, done) {
  dns.lookup(host, { all: true }, (err, list) => {
    if (err) return done(err);
    const allowed = list.filter(({ address }) => allowedAddress(address));
    if (!allowed.length) return done(Error("仅支持公开网站"));
    if (options.all) done(null, allowed);
    else done(null, allowed[0].address, allowed[0].family);
  });
}

async function download(url, signal) {
  const res = await new Promise((resolve, reject) => {
    https
      .get(
        url,
        {
          signal,
          agent: false,
          lookup: publicLookup,
          headers: {
            Accept: "text/html, application/xhtml+xml",
            "User-Agent": "AISeller/0.7 (product page preview)",
          },
        },
        resolve,
      )
      .on("error", reject);
  });
  const type = res.headers["content-type"] || "";
  const limit = 2 * 1024 * 1024;
  if (
    [301, 302, 303, 307, 308].includes(res.statusCode) &&
    res.headers.location
  ) {
    res.destroy();
    return { redirect: new URL(res.headers.location, url).href };
  }
  if (
    res.statusCode !== 200 ||
    !/^(text\/html|application\/xhtml\+xml)\b/i.test(type) ||
    +res.headers["content-length"] > limit
  ) {
    res.destroy();
    throw Error("无法读取首页");
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of res) {
    size += chunk.length;
    if (size > limit) throw Error("网页过大");
    chunks.push(chunk);
  }
  const charset = type.match(/charset=["']?([\w-]+)/i)?.[1] || "utf-8";
  return { html: new TextDecoder(charset).decode(Buffer.concat(chunks)) };
}

function clean(v, cap = 420) {
  if (typeof v !== "string") return "";
  return redact(v)
    .replace(/\[redacted\]/g, "")
    .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, cap);
}
function extractSite(html, url) {
  const tree = parse(html);
  const meta = Object.create(null),
    headings = [];
  let title = "",
    lang = "",
    canonical = "",
    paragraph = "";
  const queue = [tree];
  let visited = 0;
  while (queue.length && visited++ < 30000) {
    const node = queue.pop(),
      tag = node.tagName;
    if (
      ["script", "style", "noscript", "template", "svg", "iframe"].includes(tag)
    )
      continue;
    const attr = (name) =>
      node.attrs?.find((a) => a.name === name)?.value || "";
    if (tag === "html") lang = clean(attr("lang"), 32);
    if (tag === "meta") {
      const key = (attr("property") || attr("name")).toLowerCase();
      if (
        [
          "description",
          "og:description",
          "og:title",
          "og:site_name",
          "application-name",
          "twitter:description",
        ].includes(key)
      )
        meta[key] ||= clean(attr("content"));
    }
    if (tag === "link" && attr("rel").toLowerCase() === "canonical") {
      canonical = clean(attr("href").split(/[?#]/)[0]);
    }
    if (["title", "p", "h1"].includes(tag)) {
      const parts = [node];
      let value = "";
      while (parts.length && value.length < 1024) {
        const part = parts.pop();
        if (part.nodeName === "#text") value += part.value;
        else if (
          part.childNodes &&
          !["script", "style", "svg"].includes(part.tagName)
        )
          for (let i = part.childNodes.length - 1; i >= 0; i--)
            parts.push(part.childNodes[i]);
      }
      value = clean(value);
      if (tag === "title") title ||= value;
      if (tag === "h1" && headings.length < 2) headings.push(value);
      if (
        tag === "p" &&
        value.length >= 20 &&
        !/cookie|privacy policy/i.test(value)
      )
        paragraph ||= value;
      continue;
    }
    if (node.childNodes)
      for (let i = node.childNodes.length - 1; i >= 0; i--)
        queue.push(node.childNodes[i]);
  }
  const titleParts = (title || meta["og:title"] || "")
    .split(/\s+[–—-]\s+|[|｜:：]/)
    .map((s) => s.trim());
  const shortTitle = titleParts[0];
  const brand = titleParts.find(
    (t) =>
      t &&
      url.hostname.split(".").includes(t.toLowerCase().replace(/\s+/g, "")),
  );
  const name = clean(
    brand ||
      meta["og:site_name"] ||
      meta["application-name"] ||
      (shortTitle.length <= 50 && shortTitle) ||
      url.hostname.replace(/^www\./, ""),
    80,
  );
  const desc =
    meta.description ||
    meta["og:description"] ||
    meta["twitter:description"] ||
    [headings[0], paragraph, title].find(
      (t) => t && t !== name && t.length >= 6,
    ) ||
    "";
  // Retain just the fields consumed by the local SEO checker, never the raw document.
  const esc = (s = "") =>
    s
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll('"', "&quot;");
  const seo = `<html lang="${esc(lang)}"><head><title>${esc(title)}</title><meta name="description" content="${esc(meta.description)}"><meta property="og:title" content="${esc(meta["og:title"])}"><link rel="canonical" href="${esc(canonical)}"></head><body>${headings.map((h) => "<h1>" + esc(h) + "</h1>").join("")}</body></html>`;
  return { name, desc, url: url.href, seo };
}

async function readSite(value, get = download) {
  const start = website(value);
  const signal = AbortSignal.timeout(12000);
  let url = start;
  try {
    for (let hops = 0; hops <= 4; hops++) {
      const page = await get(url, signal);
      if (!page.redirect)
        return { source: "site", product: extractSite(page.html, url) };
      url = website(page.redirect);
    }
  } catch {}
  return {
    source: "site",
    product: {
      url: start.href,
      name: start.hostname.replace(/^www\./, ""),
      desc: "",
    },
    warning: "没有读到公开页面。可以直接补一句产品介绍，或换个网址。",
  };
}

async function readApp(root) {
  // Never launch a selected application or read its executable.
  const base = await fs.realpath(root);
  async function metadataFile(...parts) {
    const file = path.join(base, "Contents", ...parts);
    const info = await fs.lstat(file);
    if (
      !info.isFile() ||
      info.size > 512000 ||
      (await fs.realpath(file)) !== file
    )
      throw Error();
    return file;
  }
  let info;
  try {
    const plist = await metadataFile("Info.plist");
    const { stdout } = await promisify(execFile)(
      "/usr/bin/plutil",
      ["-convert", "json", "-o", "-", "--", plist],
      { timeout: 3000, maxBuffer: 1024 * 1024 },
    );
    info = JSON.parse(stdout);
    if (!info.CFBundleName && !info.CFBundleIdentifier) throw Error();
  } catch {
    throw Error("无法识别此应用，请选择已解压的 Mac .app 或粘贴官网。");
  }
  let pkg = {};
  for (const folder of ["app.asar", "app"]) {
    try {
      const file = await metadataFile("Resources", folder, "package.json");
      pkg = JSON.parse(await fs.readFile(file, "utf8")) || {};
      break;
    } catch {}
  }
  let url = "";
  try {
    if (typeof pkg.homepage === "string") url = website(pkg.homepage).href;
  } catch {}
  const name =
    clean(
      info.CFBundleDisplayName || info.CFBundleName || pkg.productName,
      80,
    ) || path.basename(root, ".app");
  const product = {
    name,
    desc: clean(pkg.description),
    url,
    bundleID: clean(info.CFBundleIdentifier, 160),
    appVersion: clean(info.CFBundleShortVersionString, 40),
  };
  return { source: "app", product };
}
async function readLocal(location) {
  if (
    !location ||
    !path.isAbsolute(location) ||
    !(await fs.stat(location)).isDirectory()
  )
    throw Error("请拖入 Mac 应用、项目文件夹或视频");
  if (/\.app$/i.test(location)) return readApp(location);
  return { source: "folder", product: await scan(location) };
}
module.exports = { readSite, readLocal, extractSite, website, allowedAddress };
