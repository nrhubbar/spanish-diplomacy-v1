// Draws the app icons: public/icons/icon.svg (and icon-maskable.svg, the same compass rose inside
// the maskable safe zone) into the PNGs the manifest and iOS use. Run `node scripts/build-icons.mjs`
// after changing an SVG; the PNGs are committed (Git LFS, .gitattributes).
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";

const dir = "public/icons/";
const jobs = [
  ["icon.svg", "icon-192.png", 192],
  ["icon.svg", "icon-512.png", 512],
  ["icon-maskable.svg", "icon-maskable-512.png", 512],
  ["icon.svg", "apple-touch-icon.png", 180]
];
for (const [source, target, size] of jobs) {
  const svg = await readFile(dir + source);
  await writeFile(dir + target, await sharp(svg, { density: 300 }).resize(size, size).png().toBuffer());
  console.log(`${target} ${size}x${size}`);
}
