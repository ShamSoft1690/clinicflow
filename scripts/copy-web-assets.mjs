import { mkdir, copyFile, writeFile } from "node:fs/promises";
await mkdir("www/icons", { recursive: true });
await copyFile("index.html", "www/index.html");
await copyFile("manifest.webmanifest", "www/manifest.webmanifest");
await copyFile("sw.js", "www/sw.js");
await copyFile("icons/clinicflow-192.svg", "www/icons/clinicflow-192.svg");
await copyFile("icons/clinicflow-512.svg", "www/icons/clinicflow-512.svg");
await writeFile("www/.nojekyll", "");
console.log("ClinicFlow web bundle copied to www/");
