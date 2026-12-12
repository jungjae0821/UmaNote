// 짧은 효과음. Web Audio로 미리 받아 디코드해 두고, 누를 때마다 지연 없이 겹쳐 재생한다
type Clip = { buf: AudioBuffer; offset: number };

let ctx: AudioContext | null = null;
const clips = new Map<string, Promise<Clip | null>>();

// 기본 출력 버퍼는 10ms쯤이라, 휴대폰에서 메뉴를 눌러 다음 페이지를 그리는 동안 버퍼가 비어 소리가 중간에 잘린다.
// 50ms로 넉넉히 잡아 누를 때 늦는 느낌 없이 끊기지 않게 한다
const LATENCY = 0.05;

function context() {
  if (!ctx) {
    try {
      ctx = new AudioContext({ latencyHint: LATENCY });
    } catch {
      ctx = new AudioContext();
    }
    watchUnlock(ctx);
  }
  return ctx;
}

/**
 * 홈 화면에 추가한 앱(특히 iOS)은 소리를 사용자 입력 안에서 직접 깨워야 하고,
 * 앱을 내렸다 올리면 "interrupted"로 멈춘다. 멈춰 있는 동안은 입력마다 깨우고 빈 소리를 한 번 내서 풀어 둔다
 */
function watchUnlock(c: AudioContext) {
  const events = ["pointerdown", "touchend", "keydown", "click"] as const;
  const unlock = () => {
    if (c.state === "running" || document.hidden) return;
    void c.resume().catch(() => {});
    try {
      const node = c.createBufferSource();
      node.buffer = c.createBuffer(1, 1, c.sampleRate);
      node.connect(c.destination);
      node.start(0);
    } catch {}
  };
  const listen = (on: boolean) =>
    events.forEach((e) =>
      on ? window.addEventListener(e, unlock, { capture: true }) : window.removeEventListener(e, unlock, { capture: true }),
    );
  c.onstatechange = () => listen(c.state !== "running");
  listen(c.state !== "running");
}

// 파일 앞의 무음 구간. 이만큼 건너뛰고 재생해야 누르자마자 소리가 난다
function leadingSilence(buf: AudioBuffer) {
  let first = buf.length;
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < first; i++) {
      if (Math.abs(d[i]) > 0.01) {
        first = i;
        break;
      }
    }
  }
  return Math.max(0, first / buf.sampleRate - 0.005);
}

function load(src: string) {
  let p = clips.get(src);
  if (!p) {
    const c = context();
    p = fetch(src)
      .then((r) => r.arrayBuffer())
      .then((b) => c.decodeAudioData(b))
      .then((buf) => ({ buf, offset: leadingSilence(buf) }))
      .catch(() => null);
    clips.set(src, p);
  }
  return p;
}

export function preloadSfx(src: string) {
  try {
    void load(src);
  } catch {}
}

export function playSfx(src: string, volume = 0.5) {
  try {
    const c = context();
    if (c.state !== "running") void c.resume().catch(() => {});
    void load(src).then((clip) => {
      if (!clip) return;
      const gain = c.createGain();
      gain.gain.value = volume;
      const node = c.createBufferSource();
      node.buffer = clip.buf;
      node.connect(gain).connect(c.destination);
      node.start(0, clip.offset);
    });
  } catch {}
}

// 마우스로 눌러 이미 울린 시각. 뒤따르는 click에서 또 울리지 않게 한다
let mouseAt = 0;

/**
 * 누르면 효과음이 나게 붙이는 props. 마우스는 누르는 순간 울리고,
 * 터치·키보드는 스크롤과 구분하려고 click에서 울린다. 기존 onClick과 겹치지 않게 capture 단계를 쓴다.
 * click의 pointerType은 브라우저·앱마다 다르게 오니 pointerdown 쪽 기록으로 가린다
 */
export function sfxPress(src: string, skip = false) {
  return {
    onPointerDown: (e: { pointerType: string; button: number }) => {
      if (e.pointerType !== "mouse") return;
      mouseAt = performance.now();
      if (!skip && e.button === 0) playSfx(src);
    },
    onClickCapture: () => {
      if (performance.now() - mouseAt < 1500) return;
      if (!skip) playSfx(src);
    },
  };
}
