// Rendert das gewählte Logo (Buzzi C3) als PNGs nach app/assets/.
// Aufruf: node export-app-assets.mjs   (braucht Google Chrome; Pfad per CHROME überschreibbar)
// Warum Chrome: rendert SVG zuverlässig, ohne dass das Projekt eine Bild-Library braucht.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const assets = join(here, "../../app/assets");
const chrome = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const uri = (f) => "data:image/svg+xml;base64," + readFileSync(join(here, f)).toString("base64");

const jobs = [
  { out: "icon.png", src: "buzzi-c3.svg", size: 1024, opaque: true }, // iOS erlaubt keine Transparenz
  { out: "adaptive-icon.png", src: "buzzi-c3-adaptive-vordergrund.svg", size: 1024 },
  { out: "adaptive-icon-background.png", src: "buzzi-c3-adaptive-hintergrund.svg", size: 1024, opaque: true },
  { out: "splash-icon.png", src: "buzzi-c3-adaptive-vordergrund.svg", size: 1024, zoom: 1.4 },
  { out: "favicon.png", src: "buzzi-c3.svg", size: 48, round: 0.225 },
].map((j) => ({ ...j, uri: uri(j.src) }));

const tmp = mkdtempSync(join(tmpdir(), "logo-"));
try {
  const page = join(tmp, "page.html");
  writeFileSync(page, `<body><script>
const jobs=${JSON.stringify(jobs)};(async()=>{for(const j of jobs){const i=new Image;i.src=j.uri;await i.decode();
const c=document.createElement("canvas");c.width=c.height=j.size;const x=c.getContext("2d",{alpha:!j.opaque});x.imageSmoothingQuality="high";
if(j.round){x.beginPath();x.roundRect(0,0,j.size,j.size,j.size*j.round);x.clip()}
const w=j.size*(j.zoom||1),o=(j.size-w)/2;x.drawImage(i,o,o,w,w);const p=document.createElement("pre");p.textContent="PNG "+j.out+" "+c.toDataURL("image/png");document.body.append(p)}})()</script></body>`);
  const dom = execFileSync(chrome, ["--headless", "--disable-gpu", `--user-data-dir=${join(tmp, "profile")}`, "--virtual-time-budget=10000", "--dump-dom", pathToFileURL(page).href], { encoding: "utf8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "ignore"] });
  const found = [...dom.matchAll(/<pre>PNG (\S+) data:image\/png;base64,([A-Za-z0-9+/=]+)<\/pre>/g)];
  if (found.length !== jobs.length) throw new Error(`Nur ${found.length} von ${jobs.length} Bildern gerendert`);
  for (const [, name, b64] of found) {
    const buf = Buffer.from(b64, "base64");
    writeFileSync(join(assets, name), buf);
    console.log(name, `${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}`, buf[25] === 6 ? "RGBA" : "RGB", buf.length);
  }
} finally {
  try { rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Chrome hält das Profil evtl. noch kurz offen */ }
}
