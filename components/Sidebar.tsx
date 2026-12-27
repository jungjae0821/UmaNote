"use client";

import { HoverLink } from "./HoverLink";
import Image from "next/image";
import horseshoe from "@/app/icon.png";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon, type IconName } from "./Icon";
import { InstallButton } from "./InstallButton";
import { PushToggle } from "./PushToggle";
import { FeedbackButton } from "./FeedbackButton";
import { SearchModal } from "./SearchModal";
import { hasUnseen, type LatestIds } from "@/lib/cafeNotices";
import { readSeen, SEEN_EVENT } from "@/lib/noticeSeen";
import { NAV_COLLAPSED_KEY } from "@/lib/navState";
import { writeStored } from "@/lib/storage";
import { decodeBgm, fetchBgm } from "@/lib/bgm";
import { BGM } from "@/lib/bgmTracks";
import { preloadSfx, sfxPress } from "@/lib/sfx";
import { afterLoad } from "@/lib/afterLoad";
import "./Sidebar.css";

// img: public/nav/의 그림(게임 그림 저작권: Cygames, Inc.). 없으면 선 아이콘을 쓴다
type Item = { href: string; label: string; icon: IconName; img?: string; newBadge?: boolean };

const GROUPS: { title: string | null; items: Item[] }[] = [
  { title: null, items: [{ href: "/", label: "홈", icon: "home" }] },
  {
    title: "게임 정보",
    items: [
      { href: "/notices", label: "공지사항", icon: "megaphone", img: "/nav/notices.webp", newBadge: true },
      { href: "/futures", label: "미래시", icon: "calendar", img: "/nav/futures.webp" },
      { href: "/events", label: "이벤트", icon: "flag", img: "/nav/events.webp" },
      { href: "/characters", label: "도감", icon: "person", img: "/nav/characters.webp" },
      { href: "/shop", label: "패키지", icon: "ticket", img: "/nav/shop.svg" },
      { href: "/birthdays", label: "생일달력", icon: "cake", img: "/nav/birthdays.webp" },
    ],
  },
  {
    title: "플래너·계산기",
    items: [
      { href: "/calculator", label: "사료계산기", icon: "calc", img: "/nav/calculator.webp" },
      { href: "/simulator", label: "가챠 시뮬레이터", icon: "cards", img: "/nav/simulator.webp?v=2" },
      { href: "/support-compare", label: "서포트 비교", icon: "chart", img: "/nav/support-compare.webp" },
    ],
  },
  {
    title: "설정",
    items: [{ href: "/sync", label: "데이터 옮기기", icon: "download" }],
  },
];

const MENU_SFX = "/sfx/menu.mp3";
const BUTTON_SFX = "/sfx/button.mp3";
const CLOSE_SFX = "/sfx/close.mp3";

// 배경음악이 있는 화면. 메뉴에 올려놓으면 파일을 받고, 누르기 시작하면 디코드해서 들어가자마자 튼다
const PAGE_BGM: Record<string, string> = { "/simulator": BGM.gachaMain.src };
function bgmWarmProps(href: string, press: ReturnType<typeof sfxPress>) {
  const src = PAGE_BGM[href];
  if (!src) return press;
  return {
    ...press,
    onPointerEnter: () => void fetchBgm(src),
    onPointerDown: (e: { pointerType: string; button: number }) => {
      void decodeBgm(src);
      press.onPointerDown(e);
    },
  };
}

function NavIcon({ it }: { it: Item }) {
  if (!it.img) return <Icon name={it.icon} />;
  return <Image src={it.img} alt="" width={24} height={24} className="nav-img" unoptimized />;
}

export function Sidebar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  useEffect(() => setOpen(false), [pathname]);
  // 휴대폰은 올려놓기가 없어 누르는 순간에야 다음 페이지를 받기 시작한다. 메뉴를 펼치면 메뉴의 페이지를 미리 받아 둔다
  const router = useRouter();
  useEffect(() => {
    if (open) for (const g of GROUPS) for (const it of g.items) router.prefetch(it.href);
  }, [open, router]);
  useEffect(() => afterLoad(() => [MENU_SFX, BUTTON_SFX, CLOSE_SFX].forEach(preloadSfx)), []);

  // PC에서 사이드바를 아이콘만 남기고 접는다. 첫 값은 layout의 인라인 스크립트가 붙인 data-nav에서 읽는다
  const [navCollapsed, setNavCollapsed] = useState(false);
  useEffect(() => setNavCollapsed(document.documentElement.dataset.nav === "collapsed"), []);
  const toggleNav = () => {
    const next = !navCollapsed;
    setNavCollapsed(next);
    if (next) document.documentElement.dataset.nav = "collapsed";
    else delete document.documentElement.dataset.nav;
    writeStored(NAV_COLLAPSED_KEY, next ? "1" : "0");
  };

  // 공지사항 페이지를 마지막으로 연 뒤 카페에 새 글이 올라왔으면 NEW!
  const [unseen, setUnseen] = useState(false);
  useEffect(() => {
    let latest: LatestIds = {};
    const check = () => setUnseen(hasUnseen(latest, readSeen()));
    fetch("/api/notices/latest")
      .then((r) => (r.ok ? (r.json() as Promise<LatestIds>) : {}))
      .then((v) => {
        latest = v;
        check();
      })
      .catch(() => {});
    window.addEventListener(SEEN_EVENT, check);
    return () => window.removeEventListener(SEEN_EVENT, check);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // 검색 창이 떠 있으면 Escape는 검색 창만 닫는다
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) setOpen(false);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // 휴대폰에서는 닫힌 서랍이 화면 밖에 숨어 있으므로, 그 안의 링크로 Tab이 들어가지 않게 한다
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <>
      <header className="topbar glass">
        <button
          type="button"
          className="icon-btn menu-btn"
          onClick={() => setOpen(true)}
          {...sfxPress(BUTTON_SFX)}
          aria-label={unseen ? "메뉴 열기, 새 공지 있음" : "메뉴 열기"}
          aria-expanded={open}
          aria-controls="side-nav"
        >
          <Icon name="menu" />
          {unseen && <span className="menu-dot" aria-hidden />}
        </button>
        <HoverLink href="/" className="logo">
          <Image src={horseshoe} alt="" width={36} height={36} className="logo-mark" />
          <span>우마노트</span>
        </HoverLink>
        <span className="topbar-spacer" aria-hidden />
      </header>

      {open && <div className="nav-scrim" onClick={() => setOpen(false)} aria-hidden />}

      <nav id="side-nav" className={`side-nav${open ? " open" : ""}`} aria-label="주 메뉴" inert={mobile && !open}>
        <div className="nav-head">
          <HoverLink href="/" className="logo">
            <Image src={horseshoe} alt="" width={36} height={36} className="logo-mark" />
            <span className="nav-label">우마노트</span>
          </HoverLink>
          <button
            type="button"
            className="icon-btn nav-toggle"
            onClick={toggleNav}
            aria-label={navCollapsed ? "사이드바 펼치기" : "사이드바 접기"}
            aria-expanded={!navCollapsed}
            title={navCollapsed ? "사이드바 펼치기" : "사이드바 접기"}
            {...sfxPress(BUTTON_SFX)}
          >
            <Icon name="sidebar" />
          </button>
          <button
            type="button"
            className="icon-btn nav-close"
            onClick={() => setOpen(false)}
            aria-label="메뉴 닫기"
            {...sfxPress(CLOSE_SFX)}
          >
            <Icon name="close" />
          </button>
        </div>
        <button type="button" className="search-btn" onClick={() => setSearchOpen(true)} title="검색">
          <Icon name="search" />
          <span className="nav-label">검색</span>
        </button>
        {GROUPS.map((g) => {
          // 접힌 사이드바에서는 묶음 제목이 없으니 묶음 접기를 무시하고 아이콘을 모두 보인다
          const hidden = g.title && !navCollapsed ? collapsed[g.title] : false;
          return (
            <div key={g.title ?? "root"} className="nav-group">
              {g.title && (
                <button
                  type="button"
                  className="nav-title"
                  aria-expanded={!hidden}
                  onClick={() => setCollapsed((c) => ({ ...c, [g.title as string]: !hidden }))}
                >
                  {g.title}
                  <span className={hidden ? "rot" : ""}>
                    <Icon name="chevronDown" />
                  </span>
                </button>
              )}
              {!hidden &&
                g.items.map((it) => (
                  <HoverLink
                    key={it.href}
                    href={it.href}
                    className="nav-link"
                    aria-current={isActive(it.href) ? "page" : undefined}
                    title={it.label}
                    {...bgmWarmProps(it.href, sfxPress(MENU_SFX, isActive(it.href)))}
                  >
                    <NavIcon it={it} />
                    <span className="nav-label">{it.label}</span>
                    {it.newBadge && unseen && <span className="nav-new">NEW!</span>}
                  </HoverLink>
                ))}
              {!hidden && g.title === "설정" && <FeedbackButton />}
            </div>
          );
        })}
        <InstallButton />
        <PushToggle />
      </nav>

      <SearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}
