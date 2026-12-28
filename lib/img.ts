import { getImageProps } from "next/image";

/** next.config.ts의 images.remotePatterns와 같은 곳과 직접 둔 이벤트 그림(public/images/events, 바꿀 때는 파일 이름도 바꾼다). 그 밖의 주소는 서버가 줄여 주지 않으니 그대로 쓴다 */
const ALLOWED = /^(?:\/images\/events\/|https:\/\/(gametora\.com\/images\/umamusume\/|media\.gametora\.com\/umamusume\/|prd-info-umamusume\.akamaized\.net\/announce\/|[a-z0-9]+\.ytimg\.com\/vi\/))/;

/** Next 기본 imageSizes·deviceSizes. 서버는 이 폭으로만 줄여 준다 */
const WIDTHS = [16, 32, 48, 64, 96, 128, 256, 384, 640, 750, 828, 1080, 1200, 1920, 2048, 3840];
/** next.config.ts의 images.qualities에 같은 값이 있어야 서버가 받아 준다 */
const QUALITY = 90;
const atLeast = (w: number) => WIDTHS.find((x) => x >= w) ?? WIDTHS[WIDTHS.length - 1];

/** 원본 폭을 아는 그림. 일본 공식 공지의 가챠 배너는 936×228이 가장 큰 판이라(더 큰 판 없음),
 *  원본 폭 이상이 필요하면 서버가 다시 압축한 webp 대신 원본 PNG를 그대로 준다(글자가 뭉개지지 않게) */
const ORIGINAL_WIDTH: [RegExp, number][] = [[/^https:\/\/prd-info-umamusume\.akamaized\.net\/announce\/\d+\/Header\/gacha_banner_/, 936]];

/**
 * 바깥 사이트 그림은 512px·936px 원본이라 작은 칸에 그대로 쓰면 몇 배를 더 받는다.
 * 화면에 보이는 폭(CSS px)을 주면 서버가 줄이고 webp로 바꾼 주소를 준다. 화면 배율 1·1.5·2·3배에 맞는 폭 가운데 브라우저가 고른다.
 * 일러스트라 압축 자국이 잘 보여 기본 화질(75)보다 높은 QUALITY로 줄인다
 * <img {...fit(src, 40)} alt="" />처럼 쓴다
 */
export function fit(src: string, width: number): { src: string; srcSet?: string; sizes?: string } {
  if (!ALLOWED.test(src)) return { src };
  // getImageProps의 src는 2배 폭 주소라, 주소 모양만 받아 폭(w=)을 바꿔 쓴다
  const base = getImageProps({ src, width, height: width, quality: QUALITY, alt: "" }).props.src;
  // 예비 서버(Vercel)에서는 줄이지 않아 원본 주소가 그대로 온다
  if (base === src) return { src };
  const url = (w: number) => base.replace(/([?&]w=)\d+/, `$1${w}`);
  const widths = [...new Set([atLeast(width), atLeast(width * 1.5), atLeast(width * 2), atLeast(width * 3)])];
  const original = ORIGINAL_WIDTH.find(([re]) => re.test(src))?.[1];
  if (original === undefined) return { src: url(widths[0]), srcSet: widths.map((w) => `${url(w)} ${w}w`).join(", "), sizes: `${width}px` };
  const smaller = widths.filter((w) => w < original);
  const set = [...smaller.map((w) => `${url(w)} ${w}w`), `${src} ${original}w`];
  return { src: smaller.length > 0 ? url(smaller[0]) : src, srcSet: set.join(", "), sizes: `${width}px` };
}

/** 가챠 시뮬레이터 배너. 넓은 화면에서는 320px 칸, 좁아지면 한 줄을 다 쓴다(simulator.css의 .sim-banner) */
export const SIM_BANNER_SIZES = "(max-width: 767px) calc(100vw - 32px), 480px";
