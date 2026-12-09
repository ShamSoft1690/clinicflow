import { mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";

const root = "android/app/src/main/res";
const assets = {
  legacy: "branding/clenqi-option-3/svg/clenqi-icon-tile.svg",
  foreground: "branding/clenqi-option-3/svg/android-foreground.svg",
  monochrome: "branding/clenqi-option-3/svg/android-monochrome.svg"
};
const densities = { mdpi:48, hdpi:72, xhdpi:96, xxhdpi:144, xxxhdpi:192 };

for (const [density, size] of Object.entries(densities)) {
  const dir = `${root}/mipmap-${density}`;
  await mkdir(dir, { recursive: true });
  for (const name of ["ic_launcher.png", "ic_launcher_round.png"]) {
    await sharp(assets.legacy).resize(size, size, { fit: "contain" }).png().toFile(`${dir}/${name}`);
  }
  const safeSize = Math.round(size * 0.66);
  const padding = Math.round((size - safeSize) / 2);
  const foreground = await sharp(assets.foreground)
    .resize(safeSize, safeSize, { fit: "contain" })
    .extend({ top: padding, bottom: padding, left: padding, right: padding, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png().toBuffer();
  await sharp(foreground).png().toFile(`${dir}/ic_launcher_foreground.png`);
}

await mkdir(`${root}/mipmap-anydpi-v26`, { recursive: true });
await mkdir(`${root}/mipmap-anydpi-v33`, { recursive: true });
await mkdir(`${root}/drawable-nodpi`, { recursive: true });
const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/clinicflow_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
`;
const themedXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/clinicflow_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />
</adaptive-icon>
`;
await Promise.all([
  writeFile(`${root}/mipmap-anydpi-v26/ic_launcher.xml`, adaptiveXml),
  writeFile(`${root}/mipmap-anydpi-v26/ic_launcher_round.xml`, adaptiveXml),
  writeFile(`${root}/mipmap-anydpi-v33/ic_launcher.xml`, themedXml),
  writeFile(`${root}/mipmap-anydpi-v33/ic_launcher_round.xml`, themedXml),
  sharp(assets.monochrome).resize(432, 432, { fit: "contain" }).png().toFile(`${root}/drawable-nodpi/ic_launcher_monochrome.png`)
]);
console.log("CLENQI Android icons installed from the three supplied source assets: adaptive raster, transparent adaptive foreground, and Android 13+ monochrome layer.");
