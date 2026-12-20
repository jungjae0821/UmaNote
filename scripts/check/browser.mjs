// 운영 사이트를 실제 브라우저로 PC·모바일 폭에서 열어 JS 오류, 실패한 요청, 깨진 그림, 가로 넘침을 본다.
import fs from "node:fs";
import { chromium } from "playwright-core";
import { errorText } from "./report.mjs";
import { sitemapPaths, STATIC_PAGES } from "./server.mjs";

const VIEWPORTS = [
  ["PC", { viewport: { width: 1440, height: 900 } }],
  ["모바일", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
];

async function launch() {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const opts = proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {};
  const installed = [process.env.CHECK_CHROME, chromium.executablePath(), "/opt/pw-browsers/chromium", "/usr/bin/google-chrome", "/usr/bin/chromium"].find((p) => p && fs.statSync(p, { throwIfNoEntry: false })?.isFile());
  return chromium.launch(installed ? { ...opts, executablePath: installed } : { ...opts, channel: "chrome" });
}

/** 종류마다 몇 개씩. 카드는 실행할 때마다 다른 것을 본다 */
function samples(paths) {
  const pick = (re, n) => {
    const all = paths.filter((p) => re.test(p));
    const turn = Math.floor(Date.now() / 21_600_000);
    return Array.from({ length: Math.min(n, all.length) }, (_, i) => all[(turn * n + i) % all.length]);
  };
  return [...pick(/^\/events\/cm-/, 2), ...pick(/^\/events\/loh-/, 1), ...pick(/^\/events\/legend-/, 2), ...pick(/^\/events\/masters-/, 1), ...pick(/^\/characters\/t/, 4), ...pick(/^\/characters\/s/, 4)];
}

async function inspect(context, base, url) {
  const problems = [];
  const page = await context.newPage();
  page.on("pageerror", (e) => problems.push(`JS 오류: ${e.message}`));
  page.on("console", (m) => {
    // 요청 실패는 아래에서 주소와 함께 적는다
    if (m.type() === "error" && !/Failed to load resource/.test(m.text())) problems.push(`콘솔: ${m.text().slice(0, 300)}`);
  });
  page.on("response", (r) => {
    if (r.status() >= 400) problems.push(`요청 ${r.status()}: ${r.url().slice(0, 200)}`);
  });
  page.on("requestfailed", (r) => {
    const why = r.failure()?.errorText ?? "";
    // 화면을 떠나며 끊은 미리 받기와, 점검이 막은 방문 통계는 실패가 아니다
    if (!/ERR_ABORTED|ERR_BLOCKED_BY_CLIENT/.test(why)) problems.push(`요청 실패 ${why}: ${r.url().slice(0, 200)}`);
  });
  try {
    await page.goto(base + url, { waitUntil: "load", timeout: 60_000 });
    await page.waitForTimeout(1200);
    // 아래쪽 그림은 화면에 들어와야 받는다
    for (let i = 0; i < 12; i++) {
      const end = await page.evaluate(() => {
        window.scrollBy(0, innerHeight * 0.9);
        return scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
      });
      await page.waitForTimeout(200);
      if (end) break;
    }
    await page.waitForTimeout(800);
    const seen = await page.evaluate(() => ({
      h1: document.querySelector("h1")?.textContent?.trim() ?? "",
      alert: document.body.innerText.includes("화면을 그리는 중에 문제가 생겼습니다"),
      broken: [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.currentSrc && i.offsetParent).map((i) => i.currentSrc.slice(0, 200)),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
    if (!seen.h1) problems.push("제목(h1)이 비어 있음");
    if (seen.alert) problems.push("오류 화면이 뜸");
    for (const src of new Set(seen.broken)) problems.push(`깨진 그림: ${src}`);
    if (seen.overflow > 1) problems.push(`가로로 ${seen.overflow}px 넘침`);
  } catch (e) {
    problems.push(errorText(e));
  } finally {
    await page.close();
  }
  return [...new Set(problems)];
}

/** 주요 조작이 되는지 */
const ACTIONS = [
  ["통합 검색", async (page, base) => {
    await page.goto(`${base}/`, { waitUntil: "load" });
    await page.waitForTimeout(1000);
    await page.keyboard.press("Control+K");
    await page.getByRole("combobox", { name: "검색어" }).fill("스페셜 위크");
    await page.locator("#search-results [role=option]").first().waitFor({ timeout: 15_000 });
  }],
  ["시뮬레이터 10연차", async (page, base) => {
    await page.goto(`${base}/simulator`, { waitUntil: "load" });
    await page.locator("button.pull-btn.ten").click();
    await page.waitForFunction(() => Object.keys(localStorage).some((k) => /sim/i.test(k) && localStorage.getItem(k).length > 20), null, { timeout: 15_000 });
  }],
  ["도감 스킬 검색", async (page, base) => {
    await page.goto(`${base}/characters`, { waitUntil: "load" });
    const input = page.getByPlaceholder("캐릭터, 스킬 이름");
    await Promise.all([page.waitForResponse((r) => r.url().includes("/api/skills") && r.ok(), { timeout: 20_000 }), input.click()]);
    await input.fill("원호의");
    await page.locator("#skill-menu [role=option]").first().waitFor({ timeout: 15_000 });
  }],
];

export async function run(report, { site }) {
  let browser;
  try {
    browser = await launch();
  } catch (e) {
    return report.fail("브라우저", "실행", `${errorText(e)} — npx playwright-core install chromium 으로 설치`, "ops");
  }
  try {
    const paths = await sitemapPaths(site);
    const urls = [...STATIC_PAGES.map(([p]) => p), ...samples(paths)];
    const proxied = !!(process.env.HTTPS_PROXY || process.env.https_proxy);
    for (const [label, device] of VIEWPORTS) {
      const context = await browser.newContext({ ...device, locale: "ko-KR", timezoneId: "Asia/Seoul", ignoreHTTPSErrors: proxied, serviceWorkers: "block" });
      // 점검이 방문자 수에 섞이지 않게 한다
      await context.route(/\/u\/|\/_vercel\//, (r) => r.abort("blockedbyclient"));
      for (const url of urls) {
        let problems = await inspect(context, site, url);
        // 두 번 모두 난 것만 오류로 본다
        if (problems.length) {
          await new Promise((r) => setTimeout(r, 5000));
          const again = new Set(await inspect(context, site, url));
          problems = problems.filter((p) => again.has(p));
        }
        if (problems.length) report.fail("화면", `${label} ${url}`, problems.join("\n"), "page");
        else report.ok("화면", `${label} ${url}`);
      }
      for (const [name, act] of label === "PC" ? ACTIONS : []) {
        const page = await context.newPage();
        try {
          await act(page, site);
          report.ok("조작", name);
        } catch (e) {
          report.fail("조작", name, errorText(e), "page");
        } finally {
          await page.close();
        }
      }
      await context.close();
    }
  } catch (e) {
    report.fail("화면", "점검 중단", errorText(e));
  } finally {
    await browser.close();
  }
}
