import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const root = path.resolve("branding/clenqi-option-3");
const svgDir = path.join(root, "svg");
const outDir = path.join(root, "png");
await mkdir(outDir, { recursive: true });

const load = async (name) => readFile(path.join(svgDir, name));
const renderSquare = async (name, size, output) => {
  await sharp(await load(name)).resize(size, size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toFile(path.join(outDir, output));
};
const renderWide = async (name, width, height, output) => {
  await sharp(await load(name)).resize(width, height, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toFile(path.join(outDir, output));
};

for (const size of [16, 32, 48]) await renderSquare("clenqi-mark.svg", size, `favicon-${size}.png`);
for (const size of [180, 192, 512, 1024]) await renderSquare("clenqi-icon-tile.svg", size, `clenqi-icon-${size}.png`);
for (const size of [48, 72, 96, 144, 192, 432]) await renderSquare("clenqi-icon-tile.svg", size, `android-launcher-${size}.png`);
await renderSquare("android-foreground.svg", 432, "android-adaptive-foreground-432.png");
await renderSquare("android-monochrome.svg", 432, "android-themed-monochrome-432.png");
await renderWide("clenqi-horizontal.svg", 1600, 381, "clenqi-horizontal-1600.png");
await renderSquare("clenqi-monochrome.svg", 512, "clenqi-monochrome-512.png");
await renderSquare("clenqi-reverse.svg", 512, "clenqi-reverse-512.png");
await renderWide("clenqi-dark.svg", 1600, 381, "clenqi-dark-1600.png");

const manifest = {
  name: "CLENQI",
  short_name: "CLENQI",
  icons: [
    { src: "clenqi-icon-192.png", sizes: "192x192", type: "image/png" },
    { src: "clenqi-icon-512.png", sizes: "512x512", type: "image/png" }
  ],
  theme_color: "#0F3D34",
  background_color: "#D8ECE5",
  display: "standalone"
};
await writeFile(path.join(outDir, "manifest-icons.example.json"), JSON.stringify(manifest, null, 2) + "\\n");
console.log(`Exported CLENQI Option 03 assets to ${outDir}`);
