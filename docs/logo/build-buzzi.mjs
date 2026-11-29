// Runde 2: Varianten von Buzzi (Entwurf C).  Aufruf: node build-buzzi.mjs
// Zeichenfläche wie in build.mjs: 1024 px = 108 dp, Safe Zone = Radius 313 px.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const INK = "#2B2340", PINK = "#FF5C8A", YELLOW = "#FFC84A", MINT = "#34D1A0", SKY = "#4DA8FF", CREAM = "#FFF6E9";

const body = (base) => `
  <path d="M-216 10C-216 -330 216 -330 216 10" fill="none" stroke-width="88"/>
  <path d="M-216 10C-216 -330 216 -330 216 10" fill="none" stroke="${MINT}" stroke-width="38"/>
  <rect x="-226" y="148" width="452" height="102" rx="51" fill="${INK}"/>
  <rect x="-226" y="114" width="452" height="102" rx="51" fill="${base}"/>
  <path d="M-186 128C-196 -70 -120 -190 0 -190S196 -70 186 128C186 172 -186 172 -186 128Z" fill="${PINK}"/>
  <ellipse cx="-86" cy="-124" rx="42" ry="17" transform="rotate(-40 -86 -124)" fill="#FFF" opacity=".4" stroke="none"/>
  <rect x="-274" y="-46" width="98" height="146" rx="42" fill="${MINT}"/>
  <rect x="176" y="-46" width="98" height="146" rx="42" fill="${MINT}"/>`;
const eyes = (px, py, r = 33) => `
  <ellipse cx="-68" cy="-26" rx="58" ry="66" fill="#FFF" stroke-width="20"/>
  <ellipse cx="68" cy="-26" rx="58" ry="66" fill="#FFF" stroke-width="20"/>
  <g stroke="none" fill="${INK}"><circle cx="${-68 + px}" cy="${-26 + py}" r="${r}"/><circle cx="${68 + px}" cy="${-26 + py}" r="${r}"/></g>
  <g stroke="none" fill="#FFF"><circle cx="${-60 + px}" cy="${-37 + py}" r="11"/><circle cx="${76 + px}" cy="${-37 + py}" r="11"/></g>`;
const grin = `<path d="M-72 66Q0 84 72 66Q66 134 0 134T-72 66Z" fill="${INK}" stroke-width="16"/>`;
const wrap = (t, s) => `<g transform="${t}" stroke="${INK}" stroke-width="26" stroke-linejoin="round" stroke-linecap="round">${s}</g>`;
const q = "M-47 -62A50 50 0 1 1 27 -18Q0 -4 0 26";
const qMark = (t) => `<g transform="${t}" fill="none" stroke-linecap="round">
  <g stroke="${INK}"><path d="${q}" transform="translate(0 16)" stroke-width="94"/><path d="${q}" stroke-width="94"/></g>
  <circle cy="108" r="50" fill="${INK}"/><circle cy="92" r="50" fill="${INK}"/>
  <path d="${q}" stroke="${YELLOW}" stroke-width="46"/><circle cy="92" r="28" fill="${YELLOW}"/></g>`;

const waves = `<g fill="none" stroke="#7CC0FF" stroke-width="46"><circle r="400"/><circle r="530"/><circle r="660"/></g>`;
const rays = Array.from({ length: 12 }, (_, i) => {
  const a = (i * Math.PI) / 6 - Math.PI / 2, b = Math.PI / 24, p = (t) => `${(900 * Math.cos(t)).toFixed(1)} ${(900 * Math.sin(t)).toFixed(1)}`;
  return `<path d="M0 0L${p(a - b)}L${p(a + b)}Z" fill="#FFD778"/>`;
}).join("");

const concepts = [
  { id: "c1", name: "C1 · Klar", bg: SKY, bgArt: waves, zoom: 1.42,
    note: "Buzzi wie vorher, aber reduziert: größere Augen, einfacherer Mund ohne Zunge, kräftigere Kopfhörer.",
    fg: wrap("translate(0 4) scale(.93)", body(YELLOW) + eyes(16, -12) + grin) },
  { id: "c2", name: "C2 · Grübler", bg: SKY, bgArt: waves, zoom: 1.4,
    note: "Buzzi schaut fragend zu einem gelben Fragezeichen hoch. Erklärt das Raten, dafür ist die Figur kleiner.",
    fg: wrap("translate(-32 44) scale(.75)", body(YELLOW) + eyes(24, -24) + `<ellipse cx="14" cy="96" rx="27" ry="30" fill="${INK}" stroke-width="10"/>`) + qMark("translate(156 -146) rotate(12) scale(.66)") },
  { id: "c3", name: "C3 · Bühne", bg: YELLOW, bgArt: rays, zoom: 1.42,
    note: "Die klare Figur auf dem gelben Strahlenhintergrund von A, mit blauem Sockel. Wärmer und mehr Party.",
    fg: wrap("translate(0 4) scale(.93)", body(SKY) + eyes(16, -12) + grin) },
];

const svg = (s, label) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-512 -512 1024 1024" width="1024" height="1024" role="img" aria-label="${label}">${s}\n</svg>\n`;
for (const c of concepts) {
  const bg = `<rect x="-512" y="-512" width="1024" height="1024" fill="${c.bg}"/>${c.bgArt}`;
  c.icon = svg(`${bg}<g transform="scale(${c.zoom})">${c.fg}</g>`, c.name);
  c.adaptive = svg(bg + c.fg, c.name);
  c.fgOnly = svg(c.fg, c.name);
  writeFileSync(join(here, `buzzi-${c.id}.svg`), c.icon);
  writeFileSync(join(here, `buzzi-${c.id}-adaptive-vordergrund.svg`), c.fgOnly);
  writeFileSync(join(here, `buzzi-${c.id}-adaptive-hintergrund.svg`), svg(bg, c.name));
}
const uri = (s) => "data:image/svg+xml;base64," + Buffer.from(s).toString("base64");
const font = (w, f) => `@font-face{font-family:Fredoka;font-weight:${w};src:url(data:font/ttf;base64,${readFileSync(join(here, "../../app/node_modules/@expo-google-fonts/fredoka", f)).toString("base64")})}`;
const mask = (c, shape, s) => `<span class="m ${shape}" style="--s:${s}px"><img src="${uri(c.adaptive)}" alt="${c.name}, ${s} px"></span>`;
const row = (label, f) => `<div class="cell lab">${label}</div>${concepts.map((c) => `<div class="cell">${f(c)}</div>`).join("")}`;
writeFileSync(join(here, "vergleich-buzzi.html"), `<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Buzzi-Varianten</title>
<style>${font(400, "400Regular/Fredoka_400Regular.ttf")}${font(700, "700Bold/Fredoka_700Bold.ttf")}
*{box-sizing:border-box}body{margin:0;background:${CREAM};color:${INK};font:400 17px/1.4 Fredoka,system-ui,sans-serif}
main{max-width:1180px;margin:auto;padding:32px 20px}h1{font-size:34px;margin:0}h2{font-size:25px;margin:0 0 4px}
.grid{display:grid;grid-template-columns:120px repeat(3,minmax(0,1fr));column-gap:20px;margin-top:20px}
.cell{padding:18px 0;border-top:2.5px solid #EFE6D8;display:flex;gap:16px;align-items:center;justify-content:center;flex-wrap:wrap}
.lab{justify-content:flex-start;color:#6A5F80}.txt{display:block;align-self:flex-start}
.big{width:100%;max-width:300px;border-radius:22.5%;display:block}
.m{position:relative;display:inline-block;width:var(--s);height:var(--s);overflow:hidden;flex:none}.circle{border-radius:50%}.sq{border-radius:28%}
.m img{position:absolute;width:150%;height:150%;left:-25%;top:-25%;max-width:none}
.wall{display:flex;gap:16px;padding:14px 18px;border-radius:16px;align-items:center}.lite{background:#E6EAF2}.dark{background:#14181f}
.safe{position:relative;width:200px;height:200px;border-radius:12px;overflow:hidden}.safe img{width:100%;display:block}
.safe i{position:absolute;border-radius:50%;left:50%;top:50%;transform:translate(-50%,-50%);width:61.11%;height:61.11%;border:2px dashed #fff;outline:1px solid ${INK}}
@media(max-width:760px){.grid{display:block}.lab{justify-content:center;padding-bottom:0}.cell+.cell:not(.lab){border:0}}
</style><main><h1>Buzzi: drei Varianten</h1><div class="grid">
${row("", (c) => `<div class="txt"><h2>${c.name}</h2>${c.note}</div>`)}
${row("Groß", (c) => `<img class="big" src="${uri(c.icon)}" alt="${c.name}">`)}
${row("Android-Masken", (c) => mask(c, "circle", 120) + mask(c, "sq", 120))}
${row("48 px", (c) => `<span class="wall lite">${mask(c, "circle", 48)}${mask(c, "sq", 48)}</span><span class="wall dark">${mask(c, "circle", 48)}${mask(c, "sq", 48)}</span>`)}
${row("24 px", (c) => `<span class="wall lite">${mask(c, "circle", 24)}${mask(c, "sq", 24)}</span>`)}
${row("Safe Zone<br>(66 von 108 dp)", (c) => `<span class="safe"><img src="${uri(c.adaptive)}" alt="${c.name} mit Safe Zone"><i></i></span>`)}
</div></main></html>`);

// Prüfseite (nur mit --check <datei>): größter Abstand eines Vordergrund-Pixels von der Mitte.
if (process.argv[2] === "--check") {
  writeFileSync(process.argv[3], `<pre id=o></pre><script>
const S=${JSON.stringify(concepts.map((c) => [c.id, uri(c.fgOnly)]))};
(async()=>{for(const [n,u] of S){const i=new Image;i.src=u;await i.decode();const c=document.createElement("canvas");c.width=c.height=1024;const x=c.getContext("2d");x.drawImage(i,0,0);const d=x.getImageData(0,0,1024,1024).data;let m=0,p,b=[1e4,1e4,-1e4,-1e4];for(let Y=0;Y<1024;Y++)for(let X=0;X<1024;X++)if(d[(Y*1024+X)*4+3]>127){const a=X-512,e=Y-512,r=Math.hypot(a,e);if(r>m){m=r;p=[a,e]}b=[Math.min(b[0],a),Math.min(b[1],e),Math.max(b[2],a),Math.max(b[3],e)]}o.append("RES "+n+" rmax="+m.toFixed(0)+" at "+p+" bbox "+b+String.fromCharCode(10))}})()</script>`);
}
