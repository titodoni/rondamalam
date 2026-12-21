import { existsSync, readFileSync } from "node:fs";

let cachedPhotoDataUri = null;

const FALLBACK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450">
  <rect width="800" height="450" fill="#e8e4db"/>
  <rect x="16" y="16" width="768" height="418" fill="none" stroke="#111" stroke-width="3"/>
  <g stroke="#222" stroke-width="2" fill="none">
    <rect x="70" y="90" width="260" height="240"/>
    <line x1="70" y1="140" x2="330" y2="140"/>
    <line x1="70" y1="190" x2="330" y2="190"/>
    <line x1="70" y1="240" x2="330" y2="240"/>
    <rect x="400" y="70" width="320" height="280"/>
    <circle cx="480" cy="180" r="48"/>
    <circle cx="620" cy="180" r="48"/>
    <line x1="480" y1="132" x2="620" y2="132"/>
    <line x1="480" y1="228" x2="620" y2="228"/>
  </g>
</svg>`;

export function getPressPhotoDataUri() {
  if (cachedPhotoDataUri) {
    return cachedPhotoDataUri;
  }
  const photoUrl = new URL("../assets/press-photo.jpg", import.meta.url);
  if (existsSync(photoUrl)) {
    const base64 = readFileSync(photoUrl).toString("base64");
    cachedPhotoDataUri = `data:image/jpeg;base64,${base64}`;
    return cachedPhotoDataUri;
  }
  return `data:image/svg+xml;base64,${Buffer.from(FALLBACK_SVG, "utf8").toString("base64")}`;
}
