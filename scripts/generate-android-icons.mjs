import { mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";
const icon = "branding/clenqi-icon.png", root = "android/app/src/main/res";
const densities = { mdpi:48, hdpi:72, xhdpi:96, xxhdpi:144, xxxhdpi:192 };
for (const [density,size] of Object.entries(densities)) {
 const dir=`${root}/mipmap-${density}`; await mkdir(dir,{recursive:true});
 await sharp(icon).resize(size,size).png().toFile(`${dir}/ic_launcher.png`);
 await sharp(icon).resize(size,size).png().toFile(`${dir}/ic_launcher_round.png`);
 const fg=size*2.25,inner=Math.round(fg*.64),pad=Math.round((fg-inner)/2);
 const bytes=await sharp(icon).resize(inner,inner,{fit:"contain"}).extend({top:pad,bottom:pad,left:pad,right:pad,background:{r:0,g:0,b:0,alpha:0}}).png().toBuffer();
 await sharp(bytes).png().toFile(`${dir}/ic_launcher_foreground.png`);
}
await mkdir(`${root}/mipmap-anydpi-v26`,{recursive:true});
const xml='<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@color/clinicflow_launcher_background"/><foreground android:drawable="@mipmap/ic_launcher_foreground"/></adaptive-icon>\n';
await Promise.all([writeFile(`${root}/mipmap-anydpi-v26/ic_launcher.xml`,xml),writeFile(`${root}/mipmap-anydpi-v26/ic_launcher_round.xml`,xml)]);
console.log("CLENQI Android launcher icons generated.");
