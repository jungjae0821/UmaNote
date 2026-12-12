// 짧은 효과음. Web Audio로 미리 받아 디코드해 두고, 누를 때마다 지연 없이 겹쳐 재생한다
type Clip = { buf: AudioBuffer; offset: number };

let ctx: AudioContext | null = null;
// 디코드한 소리는 소리 장치(ctx)마다 따로 둔다. 받은 파일은 장치를 새로 만들어도 그대로 쓴다
let clips = new Map<string, Promise<Clip | null>>();
const files = new Map<string, Promise<ArrayBuffer | null>>();
const wanted = new Set<string>();
// 재생 중인 소리. 붙잡아 두지 않으면 일부 브라우저가 소리가 끝나기 전에 치워 버린다
const playing = new Set<AudioNode>();

// 기본 출력 버퍼는 10ms쯤이라, 휴대폰에서 메뉴를 눌러 다음 페이지를 그리는 동안 버퍼가 비어 소리가 중간에 잘린다.
// 50ms로 넉넉히 잡아 누를 때 늦는 느낌 없이 끊기지 않게 한다
const LATENCY = 0.05;

/**
 * 크롬과 iOS는 소리가 한동안 없으면 실제 스피커 출력을 내려 둔다. 그 상태에서 누르면 출력을 다시 올리는 동안
 * 짧은 효과음의 앞이나 뒤가 잘리거나 아예 사라진다. 손가락이 닿는 순간부터 들리지 않는 아주 작은 소리를 흘려
 * 출력을 깨워 두고, 효과음과 페이지 전환이 끝날 때까지 유지한다
 */
const AWAKE_MS = 4000;
const HUM = 0.00002; // -94dB. 들리지 않지만 "완전한 무음"이 아니어야 출력이 내려가지 않는다
let hum: AudioScheduledSourceNode | null = null;
let awakeUntil = 0;
let awakeTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * iOS 홈 화면 앱은 앱을 내렸다 올리거나 다른 소리에 밀린 뒤, 상태는 running인데 소리가 나지 않는 일이 있다.
 * 이때는 깨워도 소용없어서, 다음 입력 때 소리 장치를 새로 만든다
 */
let stale = false;

function create() {
  let c: AudioContext;
  try {
    c = new AudioContext({ latencyHint: LATENCY });
  } catch {
    c = new AudioContext();
  }
  c.onstatechange = () => {
    if ((c.state as string) === "interrupted") stale = true;
  };
  return c;
}

function context() {
  if (!ctx || ctx.state === "closed") {
    ctx = create();
    clips = new Map();
    hum = null;
    listen();
  }
  return ctx;
}

// 앞의 장치를 닫고 새로 만든다. 사용자 입력 안에서 불러야 iOS가 새 장치를 막지 않는다
function renew() {
  stale = false;
  const old = ctx;
  ctx = null;
  stopHum();
  if (old) void old.close().catch(() => {});
  const c = context();
  wanted.forEach((src) => void load(src));
  return c;
}

function stopHum() {
  clearTimeout(awakeTimer);
  awakeTimer = undefined;
  if (hum) {
    try {
      hum.stop();
      hum.disconnect();
    } catch {}
    hum = null;
  }
}

function keepAwake(ms = AWAKE_MS) {
  if (document.hidden) return;
  const c = ctx;
  if (!c || c.state === "closed") return;
  awakeUntil = Math.max(awakeUntil, performance.now() + ms);
  if (!hum) {
    try {
      let node: AudioScheduledSourceNode;
      if (typeof c.createConstantSource === "function") {
        const s = c.createConstantSource();
        s.offset.value = HUM;
        node = s;
      } else {
        const s = c.createBufferSource();
        const b = c.createBuffer(1, 128, c.sampleRate);
        b.getChannelData(0).fill(HUM);
        s.buffer = b;
        s.loop = true;
        node = s;
      }
      node.connect(c.destination);
      node.start();
      hum = node;
    } catch {
      return;
    }
  }
  if (!awakeTimer) {
    const tick = () => {
      const left = awakeUntil - performance.now();
      if (left > 0) awakeTimer = setTimeout(tick, left);
      else stopHum();
    };
    awakeTimer = setTimeout(tick, awakeUntil - performance.now());
  }
}

let listening = false;
function listen() {
  if (listening) return;
  listening = true;
  const opts = { capture: true, passive: true } as const;
  // 손가락이 닿거나 마우스를 누르기 시작한 순간. 페이지 전환보다 먼저 출력을 깨운다
  window.addEventListener(
    "pointerdown",
    () => {
      if (document.hidden || !ctx) return;
      if (ctx.state !== "running") void ctx.resume().catch(() => {});
      keepAwake();
    },
    opts,
  );
  // 브라우저가 소리를 허락하는 입력. 멈춰 있으면 여기서 깨우고 빈 소리를 한 번 내서 풀어 둔다
  const unlock = () => {
    if (document.hidden || !ctx) return;
    const c = stale ? renew() : ctx;
    if (c.state === "running") return;
    void c.resume().catch(() => {});
    try {
      const node = c.createBufferSource();
      node.buffer = c.createBuffer(1, 1, c.sampleRate);
      node.connect(c.destination);
      node.start(0);
    } catch {}
  };
  for (const e of ["touchend", "click", "keydown"] as const) window.addEventListener(e, unlock, opts);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) return;
    stopHum();
    stale = true;
  });
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) stale = true;
  });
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

// 받기에 실패하면 기억하지 않아 다음에 다시 받는다
function fetchFile(src: string) {
  let p = files.get(src);
  if (!p) {
    p = fetch(src)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .catch(() => null);
    files.set(src, p);
    void p.then((b) => {
      if (!b && files.get(src) === p) files.delete(src);
    });
  }
  return p;
}

function load(src: string) {
  const c = context();
  const own = clips;
  let p = own.get(src);
  if (!p) {
    // decodeAudioData는 넘긴 버퍼를 비워 버리니 복사본을 넘긴다
    p = fetchFile(src)
      .then((b) => (b ? c.decodeAudioData(b.slice(0)) : null))
      .then((buf) => (buf ? { buf, offset: leadingSilence(buf) } : null))
      .catch(() => null);
    own.set(src, p);
    void p.then((v) => {
      if (!v && own.get(src) === p) own.delete(src);
    });
  }
  return p;
}

export function preloadSfx(src: string) {
  try {
    wanted.add(src);
    void load(src);
  } catch {}
}

export function playSfx(src: string, volume = 0.5) {
  try {
    const c = stale ? renew() : context();
    if (c.state !== "running") void c.resume().catch(() => {});
    keepAwake();
    void load(src).then((clip) => {
      if (!clip || c !== ctx || c.state === "closed") return;
      const gain = c.createGain();
      gain.gain.value = volume;
      const node = c.createBufferSource();
      node.buffer = clip.buf;
      node.connect(gain).connect(c.destination);
      playing.add(node);
      node.onended = () => {
        playing.delete(node);
        node.disconnect();
        gain.disconnect();
      };
      node.start(0, clip.offset);
      // 소리가 끝나고도 잠깐 더 깨워 두어 끝부분이 잘리지 않게 한다
      keepAwake((clip.buf.duration - clip.offset) * 1000 + 1500);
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
