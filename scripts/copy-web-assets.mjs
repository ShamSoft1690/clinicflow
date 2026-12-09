import { mkdir, copyFile, writeFile, readFile } from "node:fs/promises";
import { build } from "esbuild";
import sharp from "sharp";
await mkdir("www/icons", { recursive: true });
await mkdir("www/branding", { recursive: true });
await mkdir("branding", { recursive: true });
const source = "brand-assets/clenqi-logo-source.png";
const meta = await sharp(source).metadata();
if (meta.width !== 2048 || meta.height !== 768) throw new Error("Unexpected CLENQI master logo dimensions; refusing to crop incorrectly.");

// Keep the complete horizontal wordmark for brand placements.
await sharp(source).resize({ width: 1600, withoutEnlargement: true }).png({ compressionLevel: 9 }).toFile("branding/clenqi-logo.png");

// App/favicons must contain only the green medical symbol, never the CLENQI lettering.
// Locate the largest connected green component in the symbol tile, then crop tightly around it.
const tile = await sharp(source).extract({ left: 0, top: 0, width: 768, height: 768 }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { data, info } = tile;
const w = info.width, h = info.height;
const mask = new Uint8Array(w * h);
for (let i = 0; i < w * h; i++) {
  const p = i * 4, red = data[p], green = data[p + 1], blue = data[p + 2], alpha = data[p + 3];
  if (alpha > 16 && green > red * 1.045 && green > blue * 1.035 && green - Math.min(red, blue) > 7) mask[i] = 1;
}
const seen = new Uint8Array(w * h);
let best = [];
for (let start = 0; start < mask.length; start++) {
  if (!mask[start] || seen[start]) continue;
  const queue = [start], component = [];
  seen[start] = 1;
  for (let q = 0; q < queue.length; q++) {
    const idx = queue[q]; component.push(idx);
    const x = idx % w, y = Math.floor(idx / w);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const ni = ny * w + nx;
      if (mask[ni] && !seen[ni]) { seen[ni] = 1; queue.push(ni); }
    }
  }
  if (component.length > best.length) best = component;
}
if (best.length < 100) throw new Error("Could not reliably isolate the green CLENQI symbol; refusing to generate a text-containing app icon.");
let minX = w, minY = h, maxX = 0, maxY = 0;
for (const idx of best) {
  const x = idx % w, y = Math.floor(idx / w);
  minX = Math.min(minX, x); minY = Math.min(minY, y);
  maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
}
const pad = Math.ceil(Math.max(maxX - minX + 1, maxY - minY + 1) * 0.16);
const left = Math.max(0, minX - pad), top = Math.max(0, minY - pad);
const right = Math.min(w, maxX + pad + 1), bottom = Math.min(h, maxY + pad + 1);
const cropW = right - left, cropH = bottom - top;
const square = Math.max(cropW, cropH);
const symbol = await sharp(source).extract({ left, top, width: cropW, height: cropH }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const pixels = symbol.data;
for (let i = 0; i < pixels.length; i += 4) {
  const rr = pixels[i], gg = pixels[i + 1], bb = pixels[i + 2];
  if (rr > 232 && gg > 232 && bb > 232 && Math.max(rr, gg, bb) - Math.min(rr, gg, bb) < 22) pixels[i + 3] = 0;
}
const canvas = Buffer.alloc(square * square * 4, 0);
const offsetX = Math.floor((square - cropW) / 2), offsetY = Math.floor((square - cropH) / 2);
for (let y = 0; y < cropH; y++) {
  const srcStart = y * cropW * 4;
  const dstStart = ((y + offsetY) * square + offsetX) * 4;
  pixels.copy(canvas, dstStart, srcStart, srcStart + cropW * 4);
}
await sharp(canvas, { raw: { width: square, height: square, channels: 4 } }).resize(1024, 1024).png({ compressionLevel: 9 }).toFile("branding/clenqi-icon.png");
for (const size of [180, 192, 512]) await sharp("branding/clenqi-icon.png").resize(size, size).png({ compressionLevel: 9 }).toFile(`branding/clenqi-${size}.png`);
await copyFile("index.html", "www/index.html");
await copyFile("manifest.webmanifest", "www/manifest.webmanifest");
await copyFile("sw.js", "www/sw.js");
await copyFile("branding/clenqi-logo.png", "www/branding/clenqi-logo.png");
await copyFile("branding/clenqi-icon.png", "www/branding/clenqi-icon.png");
for (const size of [180, 192, 512]) await copyFile(`branding/clenqi-${size}.png`, `www/icons/clenqi-${size}.png`);
await build({ entryPoints: ["mobile/supabase-global.js"], bundle: true, format: "iife", platform: "browser", target: "es2020", outfile: "www/supabase.js" });
await build({ entryPoints: ["mobile/native-push.js"], bundle: true, format: "iife", platform: "browser", target: "es2020", outfile: "www/native-push.js" });
await build({ entryPoints: ["mobile/tenant-onboarding.js"], bundle: true, format: "iife", platform: "browser", target: "es2020", outfile: "www/tenant-onboarding.js" });
await build({ entryPoints: ["mobile/master-clinic-scope.js"], bundle: true, format: "iife", platform: "browser", target: "es2020", outfile: "www/master-clinic-scope.js" });
const html = await readFile("www/index.html", "utf8");
const anchor = '<script defer src="/tenant-onboarding.js"></script>';
if (!html.includes(anchor)) throw new Error("Tenant onboarding script anchor not found in index.html");
await writeFile("www/index.html", html.replace(anchor, anchor + '<script defer src="/master-clinic-scope.js"></script>'));
await writeFile("www/.nojekyll", "");
console.log("CLENQI wordmark and symbol-only app icons generated.");
