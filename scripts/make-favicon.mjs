// app/icon.png로 app/favicon.ico를 만든다. 실행: node scripts/make-favicon.mjs
// 구글 검색 파비콘은 48px 배수를 권장하므로 48·96을 넣고, 브라우저 탭용 16·32도 함께 담는다
import sharp from "sharp";
import { writeFile } from "node:fs/promises";

const SIZES = [96, 48, 32, 16]; // Next가 첫 이미지 크기로 sizes를 붙이므로 큰 것부터
const pngs = await Promise.all(
  SIZES.map((s) => sharp("app/icon.png").resize(s, s, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer()),
);

// ICO 머리(6바이트) + 항목(16바이트씩) + PNG 본문
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(SIZES.length, 4);

let offset = 6 + 16 * SIZES.length;
const entries = SIZES.map((s, i) => {
  const e = Buffer.alloc(16);
  e.writeUInt8(s >= 256 ? 0 : s, 0);
  e.writeUInt8(s >= 256 ? 0 : s, 1);
  e.writeUInt8(0, 2);
  e.writeUInt8(0, 3);
  e.writeUInt16LE(1, 4);
  e.writeUInt16LE(32, 6);
  e.writeUInt32LE(pngs[i].length, 8);
  e.writeUInt32LE(offset, 12);
  offset += pngs[i].length;
  return e;
});

await writeFile("app/favicon.ico", Buffer.concat([header, ...entries, ...pngs]));
console.log("app/favicon.ico", SIZES.join("·"));
