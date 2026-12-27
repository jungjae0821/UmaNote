"""경기천년제목·경기천년바탕을 woff2 조각으로 나눠 public/fonts와 app/fonts.css를 만든다.

원본 woff는 한글 11,172자와 한자까지 통째로 들어 있어 둘이 합쳐 4MB가 넘는다.
조각마다 unicode-range를 달아 두면 브라우저는 페이지에 쓰인 글자가 든 조각만 받는다.
같은 글자를 덮는 @font-face가 여럿이면 나중에 선언한 것부터 고르므로,
자주 쓰는 한글 2,350자(KS X 1001) 조각을 맨 뒤에 두고 나머지 한글은 연속 구간으로 나눠 앞에 둔다.
2,350자는 다시 이 사이트의 화면·데이터에 나오는 글자(scripts/font-site-chars.txt)인 ko-site와 나머지 ko-rest로 나눈다.
ko-site에 없는 글자가 나오면 ko-rest를 함께 받을 뿐 글꼴은 깨지지 않는다.

준비: pip install fonttools brotli
원본: https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_one@1.0/GyeonggiTitleM.woff
      https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_one@1.0/GyeonggiBatang.woff
실행: python scripts/subset-fonts.py <GyeonggiTitleM.woff> <GyeonggiBatang.woff>
"""

import shutil
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
# 조각을 다시 만들면 올린다. 파일 주소가 바뀌어야 1년짜리 브라우저 캐시를 피한다
VERSION = "v1"

FAMILIES = [
    # (CSS 이름, 폴더 이름, 원본 인자 위치)
    ("경기천년제목", "gyeonggi-title", 1),
    ("경기천년바탕", "gyeonggi-batang", 2),
]

HANGUL = (0xAC00, 0xD7A3)
CJK = (0x4E00, 0x9FFF)
HANGUL_CHUNKS = 8
CJK_CHUNK_GLYPHS = 240

SITE_CHARS = Path(__file__).resolve().parent / "font-site-chars.txt"

BASE = [(0x20, 0x7E), (0xA0, 0xFF), (0x2000, 0x206F), (0x2100, 0x27FF), (0x3000, 0x303F), (0x3130, 0x318F), (0xFF00, 0xFFEF)]
KANA = [(0x3040, 0x30FF)]


def ks_hangul() -> list[int]:
    """KS X 1001 완성형 한글 2,350자"""
    out = set()
    for hi in range(0xB0, 0xC9):
        for lo in range(0xA1, 0xFF):
            try:
                out.add(ord(bytes([hi, lo]).decode("euc_kr")))
            except UnicodeDecodeError:
                pass
    return sorted(c for c in out if HANGUL[0] <= c <= HANGUL[1])


def site_hangul() -> list[int]:
    """사이트에 나오는 한글 가운데 KS X 1001에 든 것"""
    used = {ord(c) for c in SITE_CHARS.read_text(encoding="utf-8")}
    return [c for c in ks_hangul() if c in used]


def to_ranges(codes: list[int]) -> list[tuple[int, int]]:
    ranges: list[tuple[int, int]] = []
    for c in sorted(codes):
        if ranges and c == ranges[-1][1] + 1:
            ranges[-1] = (ranges[-1][0], c)
        else:
            ranges.append((c, c))
    return ranges


def css_range(ranges: list[tuple[int, int]]) -> str:
    return ",".join(f"U+{a:X}" if a == b else f"U+{a:X}-{b:X}" for a, b in ranges)


def expand(ranges: list[tuple[int, int]]) -> list[int]:
    return [c for a, b in ranges for c in range(a, b + 1)]


def slices(cmap: set[int]) -> list[tuple[str, list[tuple[int, int]]]]:
    """(조각 이름, unicode-range) 목록. 선언 순서대로이며 뒤에 있을수록 먼저 고른다"""
    out: list[tuple[str, list[tuple[int, int]]]] = [("base", BASE)]
    span = (HANGUL[1] - HANGUL[0] + 1 + HANGUL_CHUNKS - 1) // HANGUL_CHUNKS
    for i in range(HANGUL_CHUNKS):
        a = HANGUL[0] + i * span
        out.append((f"ko-{i + 1}", [(a, min(a + span - 1, HANGUL[1]))]))
    # 한자는 글리프가 든 코드포인트 수로 나눠 조각 크기를 고르게 한다
    cjk = sorted(c for c in cmap if CJK[0] <= c <= CJK[1])
    for i in range(0, len(cjk), CJK_CHUNK_GLYPHS):
        part = cjk[i : i + CJK_CHUNK_GLYPHS]
        out.append((f"cjk-{i // CJK_CHUNK_GLYPHS + 1}", [(part[0], part[-1])]))
    if any(KANA[0][0] <= c <= KANA[0][1] for c in cmap):
        out.append(("kana", KANA))
    site = set(site_hangul())
    out.append(("ko-rest", to_ranges([c for c in ks_hangul() if c not in site])))
    out.append(("ko-site", to_ranges(sorted(site))))
    return out


def write_slice(src: Path, codes: list[int], dest: Path) -> None:
    font = TTFont(src)
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["*"]
    opts.name_IDs = ["*"]
    opts.name_languages = ["*"]
    opts.notdef_outline = True
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=codes)
    sub.subset(font)
    font.flavor = "woff2"
    font.save(dest)


def main() -> None:
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    css = [
        "/* scripts/subset-fonts.py가 만든 파일. 손으로 고치지 않는다 */",
        "/* 조각마다 unicode-range가 있어 페이지에 쓰인 글자가 든 조각만 받는다. 뒤에 선언한 조각부터 고른다 */",
    ]
    preload: list[str] = []
    for name, slug, arg in FAMILIES:
        src = Path(sys.argv[arg])
        cmap = set(TTFont(src).getBestCmap())
        out_dir = ROOT / "public" / "fonts" / slug
        # 새 조각은 임시 폴더에 다 만든 뒤에 바꿔 넣는다. 만들다 실패해도 지금 쓰는 글꼴이 지워지지 않게
        build_dir = out_dir.with_name(slug + ".tmp")
        if build_dir.exists():
            shutil.rmtree(build_dir)
        (build_dir / VERSION).mkdir(parents=True)
        common = set(ks_hangul())
        for part, ranges in slices(cmap):
            codes = [c for c in expand(ranges) if c in cmap]
            # ko-N은 2,350자 밖 글자를 쓸 때만 받으므로, ko-site·ko-rest 조각에 이미 있는 글자는 빼서 가볍게 한다
            if part.startswith("ko-") and part not in ("ko-site", "ko-rest"):
                codes = [c for c in codes if c not in common]
            if not codes:
                continue
            file = build_dir / VERSION / f"{part}.woff2"
            write_slice(src, codes, file)
            url = f"/fonts/{slug}/{VERSION}/{part}.woff2"
            if part in ("base", "ko-site"):
                preload.append(url)
            css.append(
                "@font-face {\n"
                f'  font-family: "{name}";\n'
                f'  src: url("{url}") format("woff2");\n'
                "  font-display: swap;\n"
                f"  unicode-range: {css_range(ranges)};\n"
                "}"
            )
            print(f"{url} {file.stat().st_size // 1024}KB")
        if out_dir.exists():
            shutil.rmtree(out_dir)
        build_dir.rename(out_dir)
    (ROOT / "app" / "fonts.css").write_text("\n".join(css) + "\n", encoding="utf-8")
    print("preload:", preload)


if __name__ == "__main__":
    main()
