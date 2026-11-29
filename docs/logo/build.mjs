// Erzeugt die Logo-Entwürfe (SVG) und die Vergleichsansicht.  Aufruf: node build.mjs
// Zeichenfläche = Adaptive-Icon-Layer: 1024 px entsprechen 108 dp, Ursprung in der Mitte.
// Safe Zone: Kreis mit 66 dp Durchmesser -> Radius 313 px.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const INK = "#2B2340", PINK = "#FF5C8A", YELLOW = "#FFC84A", MINT = "#34D1A0", SKY = "#4DA8FF", LILAC = "#A98BFF", CREAM = "#FFF6E9";
const SW = 24; // Konturstärke

const rays = (color, n = 12) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i * 2 * Math.PI) / n - Math.PI / 2, b = Math.PI / n / 2, r = 900;
    const p = (t) => `${(r * Math.cos(t)).toFixed(1)} ${(r * Math.sin(t)).toFixed(1)}`;
    return `<path d="M0 0L${p(a - b)}L${p(a + b)}Z" fill="${color}"/>`;
  }).join("");

const concepts = [
  {
    id: "a", file: "a-buzzer-platte", name: "Buzzer-Platte", bg: YELLOW, zoom: 1.32,
    bgArt: rays("#FFD778"),
    fg: `
  <circle cy="22" r="272" fill="${INK}" stroke="${INK}" stroke-width="${SW}"/>
  <circle cy="-16" r="272" fill="#4A3D70" stroke="${INK}" stroke-width="${SW}"/>
  <g fill="none" stroke-linecap="round" stroke="${LILAC}" stroke-width="14">
    <path d="M-231 -62A236 236 0 0 1 -46 -247"/><path d="M231 30A236 236 0 0 1 46 215"/>
    <path d="M-196 -45A198 198 0 0 1 -98 -188"/><path d="M196 13A198 198 0 0 1 98 156"/>
  </g>
  <circle cy="8" r="152" fill="${INK}" stroke="${INK}" stroke-width="${SW}"/>
  <circle cy="-24" r="152" fill="${PINK}" stroke="${INK}" stroke-width="${SW}"/>
  <ellipse cx="-72" cy="-110" rx="46" ry="20" transform="rotate(-38 -72 -110)" fill="#FFF" opacity=".4"/>
  <g transform="translate(0 -24) scale(.93) translate(0 10)"><path d="M-47 -62A50 50 0 1 1 27 -18Q0 -4 0 26" fill="none" stroke="#FFF" stroke-width="42" stroke-linecap="round"/><circle cy="83" r="25" fill="#FFF"/></g>`,
  },
  {
    id: "b", file: "b-raetselnote", name: "Rätselnote", bg: LILAC, zoom: 1.45,
    bgArt: [
      [-400, -330, 34, YELLOW], [-215, -150, 16, MINT], [-240, -420, 24, CREAM], [420, -300, 30, MINT], [230, -420, 24, PINK],
      [218, 150, 20, MINT], [430, 250, 34, PINK], [262, 30, 14, CREAM], [-250, 10, 20, PINK], [-430, 400, 32, MINT], [-205, 160, 18, YELLOW], [150, 440, 30, YELLOW],
    ].map(([x, y, r, c], i) => i % 2
      ? `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`
      : `<rect x="${x - r}" y="${y - r * 0.6}" width="${2 * r}" height="${1.2 * r}" rx="8" transform="rotate(${i * 37} ${x} ${y})" fill="${c}"/>`).join(""),
    // Der Haken des Fragezeichens ist zugleich Hals der Note, der Punkt ihr Kopf.
    fg: `
  <g transform="translate(-6 8) scale(.87)">
  <g fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M-100 -118A118 118 0 1 1 88 -47Q50 -14 50 40V165" transform="translate(0 26)" stroke="${INK}" stroke-width="148"/>
    <path d="M-100 -118A118 118 0 1 1 88 -47Q50 -14 50 40V165" stroke="${INK}" stroke-width="148"/>
    <path d="M-100 -118A118 118 0 1 1 88 -47Q50 -14 50 40V165" stroke="${YELLOW}" stroke-width="98"/>
    <path d="M-96 -146A118 118 0 0 1 -8 -214" stroke="#FFF" stroke-width="22" opacity=".6"/>
  </g>
  <ellipse cx="-34" cy="218" rx="136" ry="96" transform="rotate(-16 -34 218)" fill="${INK}" stroke="${INK}" stroke-width="${SW}"/>
  <ellipse cx="-34" cy="186" rx="136" ry="96" transform="rotate(-16 -34 186)" fill="${PINK}" stroke="${INK}" stroke-width="${SW}"/>
  <ellipse cx="-84" cy="146" rx="44" ry="19" transform="rotate(-26 -84 146)" fill="#FFF" opacity=".45"/>
  </g>`,
  },
  {
    id: "c", file: "c-buzzi", name: "Buzzi", bg: SKY, zoom: 1.45,
    bgArt: `<g fill="none" stroke="#7CC0FF" stroke-width="46"><circle r="390"/><circle r="520"/><circle r="650"/></g>`,
    fg: `
  <g transform="translate(0 4) scale(.92)" stroke="${INK}" stroke-width="${SW}" stroke-linejoin="round">
  <path d="M-216 10C-216 -330 216 -330 216 10" fill="none" stroke-width="80"/>
  <path d="M-216 10C-216 -330 216 -330 216 10" fill="none" stroke="${MINT}" stroke-width="34"/>
  <rect x="-226" y="146" width="452" height="102" rx="51" fill="${INK}"/>
  <rect x="-226" y="112" width="452" height="102" rx="51" fill="${YELLOW}"/>
  <path d="M-186 128C-196 -70 -120 -190 0 -190S196 -70 186 128C186 172 -186 172 -186 128Z" fill="${PINK}"/>
  <ellipse cx="-84" cy="-120" rx="44" ry="18" transform="rotate(-40 -84 -120)" fill="#FFF" opacity=".4" stroke="none"/>
  <rect x="-270" y="-42" width="92" height="138" rx="40" fill="${MINT}"/>
  <rect x="178" y="-42" width="92" height="138" rx="40" fill="${MINT}"/>
  <ellipse cx="-66" cy="-24" rx="52" ry="60" fill="#FFF" stroke-width="18"/>
  <ellipse cx="66" cy="-24" rx="52" ry="60" fill="#FFF" stroke-width="18"/>
  <g stroke="none" fill="${INK}"><circle cx="-48" cy="-38" r="29"/><circle cx="84" cy="-38" r="29"/></g>
  <g stroke="none" fill="#FFF"><circle cx="-40" cy="-48" r="10"/><circle cx="92" cy="-48" r="10"/></g>
  <path d="M-62 62Q0 78 62 62Q58 126 0 126T-62 62Z" fill="${INK}" stroke-width="16"/>
  <path d="M-30 112Q0 84 30 112Q16 124 0 124T-30 112Z" fill="${YELLOW}" stroke="none"/>
  </g>`,
  },
];

const svg = (body, label) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-512 -512 1024 1024" width="1024" height="1024" role="img" aria-label="${label}">${body}\n</svg>\n`;
const bgRect = (c) => `<rect x="-512" y="-512" width="1024" height="1024" fill="${c.bg}"/>${c.bgArt}`;
for (const c of concepts) {
  c.icon = svg(`${bgRect(c)}<g transform="scale(${c.zoom})">${c.fg}</g>`, c.name); // iOS/Store, randlos
  c.adaptive = svg(`${bgRect(c)}${c.fg}`, c.name); // beide Layer zusammen
  c.fgOnly = svg(c.fg, c.name); // Adaptive-Vordergrund
  writeFileSync(join(here, `${c.file}.svg`), c.icon);
  writeFileSync(join(here, `${c.file}-adaptive-vordergrund.svg`), c.fgOnly);
  writeFileSync(join(here, `${c.file}-adaptive-hintergrund.svg`), svg(bgRect(c), c.name));
}
const uri = (s) => "data:image/svg+xml;base64," + Buffer.from(s).toString("base64");
const font = (w, f) => `@font-face{font-family:Fredoka;font-weight:${w};src:url(data:font/ttf;base64,${readFileSync(join(here, "../../app/node_modules/@expo-google-fonts/fredoka", f)).toString("base64")})}`;

const text = {
  a: ["Eine Schallplatte, deren Label der rosa Buzzer mit Fragezeichen ist.", "Musik, Buzzer und Raten in einer Form. Der Kreis passt genau in jede Maske.", "Schallplatten sind als Musiksymbol verbreitet, und die Rillen verschwinden sehr klein."],
  b: ["Fragezeichen und Note in einem Zug: Der Haken ist der Notenhals, der Punkt der Notenkopf.", "Markanteste Silhouette, auch einfarbig und winzig erkennbar.", "Wirkt zuerst wie ein Fragezeichen, die Note sieht man erst auf den zweiten Blick. Der Buzzer steckt nur im rosa Punkt."],
  c: ["Der Buzzer als Maskottchen mit Kopfhörern, das dem Song lauscht.", "Am meisten Persönlichkeit. Kann in der App reagieren, etwa jubeln oder grübeln.", "Die meisten Details. Das Raten steckt nur im Blick, ein Fragezeichen fehlt."],
};
const mask = (c, shape, s) => `<span class="m ${shape}" style="--s:${s}px"><img src="${uri(c.adaptive)}" alt="${c.name}, ${shape === "circle" ? "Kreismaske" : "abgerundetes Quadrat"}, ${s} px"></span>`;
const row = (label, f) => `<div class="cell lab">${label}</div>${concepts.map((c) => `<div class="cell">${f(c)}</div>`).join("")}`;
const html = `<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Logo-Vorschläge</title>
<style>${font(400, "400Regular/Fredoka_400Regular.ttf")}${font(700, "700Bold/Fredoka_700Bold.ttf")}
*{box-sizing:border-box}body{margin:0;background:${CREAM};color:${INK};font:400 17px/1.4 Fredoka,system-ui,sans-serif}
main{max-width:1180px;margin:auto;padding:32px 20px}h1{font-size:34px;margin:0 0 4px}h2{font-size:25px;margin:0 0 4px}p{margin:0 0 8px}
.grid{display:grid;grid-template-columns:120px repeat(3,minmax(0,1fr));column-gap:20px;margin-top:20px}
.cell{padding:18px 0;border-top:2.5px solid #EFE6D8;display:flex;gap:16px;align-items:center;justify-content:center;flex-wrap:wrap}
.lab{justify-content:flex-start;color:#6A5F80}.txt{display:block}
.big{width:100%;max-width:300px;border-radius:22.5%;display:block}
.m{position:relative;display:inline-block;width:var(--s);height:var(--s);overflow:hidden;flex:none}.circle{border-radius:50%}.sq{border-radius:28%}
.m img{position:absolute;width:150%;height:150%;left:-25%;top:-25%;max-width:none}
.wall{display:flex;gap:16px;padding:14px 18px;border-radius:16px;align-items:center}.lite{background:#E6EAF2}.dark{background:#14181f}
.safe{position:relative;width:200px;height:200px;border-radius:12px;overflow:hidden}.safe img{width:100%;display:block}
.safe i{position:absolute;border-radius:50%;left:50%;top:50%;transform:translate(-50%,-50%);width:61.11%;height:61.11%;border:2px dashed #fff;outline:1px solid ${INK}}
@media(max-width:760px){.grid{display:block}.lab{justify-content:center;padding-bottom:0}.cell+.cell:not(.lab){border:0}}
</style><main><h1>Erkennst du den Song: drei Logo-Vorschläge</h1><p>Farben, Konturen und Schrift stammen aus dem App-Design.</p>
<div class="grid">
${row("", (c) => `<div class="txt"><h2>${c.id.toUpperCase()} · ${c.name}</h2>${text[c.id][0]}</div>`)}
${row("Groß", (c) => `<img class="big" src="${uri(c.icon)}" alt="${c.name}">`)}
${row("Android-Masken", (c) => mask(c, "circle", 120) + mask(c, "sq", 120))}
${row("48 px", (c) => `<span class="wall lite">${mask(c, "circle", 48)}${mask(c, "sq", 48)}</span><span class="wall dark">${mask(c, "circle", 48)}${mask(c, "sq", 48)}</span>`)}
${row("24 px", (c) => `<span class="wall lite">${mask(c, "circle", 24)}${mask(c, "sq", 24)}</span>`)}
${row("Safe Zone<br>(66 von 108 dp)", (c) => `<span class="safe"><img src="${uri(c.adaptive)}" alt="${c.name} mit Safe Zone"><i></i></span>`)}
${row("Vorteil", (c) => `<div class="txt">${text[c.id][1]}</div>`)}
${row("Nachteil", (c) => `<div class="txt">${text[c.id][2]}</div>`)}
</div></main></html>`;
writeFileSync(join(here, "vergleich.html"), html);

// Prüfseite (nur mit --check <datei>): größter Abstand eines Vordergrund-Pixels von der Mitte.
if (process.argv[2] === "--check") {
  writeFileSync(process.argv[3], `<pre id=o></pre><script>
const S=${JSON.stringify(concepts.map((c) => [c.id, uri(c.fgOnly)]))};
(async()=>{for(const [n,u] of S){const i=new Image;i.src=u;await i.decode();const c=document.createElement("canvas");c.width=c.height=1024;const x=c.getContext("2d");x.drawImage(i,0,0);const d=x.getImageData(0,0,1024,1024).data;let m=0,p,b=[1e4,1e4,-1e4,-1e4];for(let Y=0;Y<1024;Y++)for(let X=0;X<1024;X++)if(d[(Y*1024+X)*4+3]>127){const a=X-512,e=Y-512,r=Math.hypot(a,e);if(r>m){m=r;p=[a,e]}b=[Math.min(b[0],a),Math.min(b[1],e),Math.max(b[2],a),Math.max(b[3],e)]}o.append("RES "+n+" rmax="+m.toFixed(0)+" at "+p+" bbox "+b+String.fromCharCode(10))}})()</script>`);
}
