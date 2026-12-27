"use client";

import { HoverLink } from "@/components/HoverLink";
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { SupportTypeIcon } from "@/components/SupportTypeIcon";
import { skillArt } from "@/lib/art";
import type { CardKey, SkillEntry } from "@/lib/skillSearch";
import { SkillSearch } from "./SkillSearch";
import type { Lane, SupportType } from "@/lib/gametora";
import "./characters.css";
import { shineDelay } from "@/lib/shine";
import { useNow } from "@/lib/useToday";
import { fit } from "@/lib/img";
import { onTabListKeyDown } from "@/components/tabKeys";

/** 휴대폰 첫 화면에 보이는 카드 수(2장씩 두 줄). 화면이 뜨자마자 보이니 먼저 받는다 */
const EAGER_CARDS = 4;

export type ListCard = {
  id: number;
  lane: Lane;
  name: string;
  title: string;
  rarity: number;
  /** 준비 중 카드는 같은 캐릭터의 기존 카드 그림, 처음 나오는 캐릭터면 null */
  art: string | null;
  /** 한국서버 출시일(확정 또는 가챠 일정) */
  releaseKr: number | null;
  /** 이 시각(유닉스 초)부터 출시. 첫 픽업이 열리는 시작일 12:00 */
  releaseAt: number | null;
  /** 이 시각(유닉스 초)까지 신규 표시. 첫 픽업이 닫히는 종료일 11:59:59 */
  newUntil: number | null;
  obtained: string;
  supportType?: SupportType;
  aptitude?: string[];
  /** 상세 주소. 없으면 /characters/t<ID>·s<ID> */
  href?: string;
  /** 일본 공식 공지에만 있고 카드 자료가 아직 없는 새 카드 */
  pending?: boolean;
};

const SUPPORT_TYPES: { v: SupportType; label: string }[] = [
  { v: "speed", label: "스피드" },
  { v: "stamina", label: "스태미나" },
  { v: "power", label: "파워" },
  { v: "guts", label: "근성" },
  { v: "intelligence", label: "지능" },
  { v: "friend", label: "우정" },
  { v: "group", label: "그룹" },
];
// aptitude 순서: 잔디, 더트, 단거리, 마일, 중거리, 장거리, 도주, 선행, 선입, 추입
const DISTANCES = [
  { i: 2, label: "단거리" },
  { i: 3, label: "마일" },
  { i: 4, label: "중거리" },
  { i: 5, label: "장거리" },
];
const STYLES = [
  { i: 6, label: "도주" },
  { i: 7, label: "선행" },
  { i: 8, label: "선입" },
  { i: 9, label: "추입" },
];
const OBTAINED: Record<string, string> = {
  gacha: "가챠",
  story_event: "스토리 이벤트",
  limited_quest: "기간 한정",
  main_story: "메인 스토리",
  shop: "상점",
  promo: "프로모션",
};

type Filters = {
  rarity: number[];
  types: SupportType[];
  distance: number[];
  style: number[];
  obtained: string[];
  release: "all" | "released" | "upcoming";
};

const EMPTY: Filters = { rarity: [], types: [], distance: [], style: [], obtained: [], release: "all" };

type Saved = { lane: Lane; f: Filters; query: string; skills: SkillEntry[]; sort: "release" | "name"; scrollY: number };

// 상세로 갔다가 뒤로가기 하면 목록이 새로 마운트되므로, 마지막 상태를 모듈에 들고 있다가
// 뒤로/앞으로 이동(popstate)으로 돌아왔을 때만 되살린다. 새로고침하면 모듈이 초기화된다.
let saved: Saved | null = null;
// 뒤로/앞으로 이동으로 도착한 주소. 다른 화면에서 뒤로가기 한 뒤 링크로 도감에 들어와도 예전 필터를 되살리지 않게 주소까지 본다
let poppedTo: string | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    poppedTo = window.location.pathname;
  });
}
const poppedBackHere = () => poppedTo !== null && poppedTo === window.location.pathname;

const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
const cardKey = (c: ListCard): CardKey => `${c.lane === "train" ? "t" : "s"}${c.id}`;
const good = (grade?: string) => grade === "A" || grade === "S";

function Group({ title, children, defaultOpen = false }: { title: string; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="fg">
      <button type="button" className="fg-title" aria-expanded={open} onClick={() => setOpen(!open)}>
        {title}
        <span className={open ? "" : "rot"}>
          <Icon name="chevronDown" />
        </span>
      </button>
      {open && <div className="fg-body">{children}</div>}
    </div>
  );
}

export function CharactersView({ cards, serverNow }: { cards: ListCard[]; serverNow: number }) {
  // 첫 화면은 서버가 그린 시각으로 맞추고, 마운트 뒤 브라우저 시계로 바꿔 정오에 픽업이 열리고 닫힐 때 바로 딱지를 바꾼다
  const now = useNow() ?? serverNow;
  const [restore] = useState(() => (typeof window !== "undefined" && poppedBackHere() ? saved : null));
  // 육성 우마무스메와 서포트 카드는 탭으로 나눠 따로 본다. 처음엔 육성
  const [lane, setLane] = useState<Lane>(restore?.lane ?? "train");
  const [f, setF] = useState<Filters>(restore?.f ?? EMPTY);
  const [query, setQuery] = useState(restore?.query ?? "");
  // 고른 스킬을 모두 가진 카드만 남긴다
  const [skills, setSkills] = useState<SkillEntry[]>(restore?.skills ?? []);
  const [sort, setSort] = useState<"release" | "name">(restore?.sort ?? "release");

  useLayoutEffect(() => {
    poppedTo = null;
    if (restore) window.scrollTo(0, restore.scrollY);
  }, [restore]);

  useEffect(() => {
    saved = { lane, f, query, skills, sort, scrollY: saved?.scrollY ?? 0 };
  }, [lane, f, query, skills, sort]);

  useEffect(() => {
    const onScroll = () => {
      if (saved) saved.scrollY = window.scrollY;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const isUpcoming = useCallback((c: ListCard) => c.releaseAt === null || now < c.releaseAt, [now]);
  const isNew = (c: ListCard) => !isUpcoming(c) && c.newUntil !== null && now <= c.newUntil;

  // 탭에 조건에 맞는 장수를 적으므로 두 종류를 함께 거른다. 한쪽에만 있는 조건은 그쪽 카드에만 건다
  const matched = useMemo(() => {
    const q = query.replace(/\s/g, "").toLowerCase();
    return cards.filter((c) => {
      if (f.rarity.length && !f.rarity.includes(c.rarity)) return false;
      if (f.types.length && c.lane === "support" && !f.types.includes(c.supportType as SupportType)) return false;
      if (f.distance.length && c.lane === "train" && !f.distance.some((i) => good(c.aptitude?.[i]))) return false;
      if (f.style.length && c.lane === "train" && !f.style.some((i) => good(c.aptitude?.[i]))) return false;
      if (f.obtained.length && !f.obtained.includes(c.obtained)) return false;
      if (f.release === "released" && isUpcoming(c)) return false;
      if (f.release === "upcoming" && !isUpcoming(c)) return false;
      if (q && !`${c.name}${c.title}`.replace(/\s/g, "").toLowerCase().includes(q)) return false;
      if (!skills.every((s) => s.cards[cardKey(c)])) return false;
      return true;
    });
  }, [cards, f, query, skills, isUpcoming]);

  const list = useMemo(() => {
    return matched.filter((c) => c.lane === lane).sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name, "ko") || a.id - b.id
        : // 미출시 카드는 일정이 잡혀 있어도 맨 뒤로
          (isUpcoming(b) ? -Infinity : (b.releaseKr as number)) - (isUpcoming(a) ? -Infinity : (a.releaseKr as number)) || b.id - a.id,
    );
  }, [matched, lane, sort, isUpcoming]);

  const RARITY_LABEL = lane === "support" ? ["", "R", "SR", "SSR"] : ["", "★1", "★2", "★3"];
  const active = JSON.stringify(f) !== JSON.stringify(EMPTY);

  // 탭을 바꾸면 그쪽에 없는 조건(육성의 적성, 서포트의 타입)은 비운다
  const switchLane = (l: Lane) => {
    if (l === lane) return;
    setLane(l);
    setF(l === "train" ? { ...f, types: [] } : { ...f, distance: [], style: [] });
  };

  return (
    <>
      <div className="chars-tabs seg" role="tablist" aria-label="카드 종류" onKeyDown={onTabListKeyDown}>
        {(["train", "support"] as const).map((l) => (
          <button key={l} type="button" role="tab" aria-selected={lane === l} tabIndex={lane === l ? 0 : -1} onClick={() => switchLane(l)}>
            {l === "train" ? "육성 우마무스메" : "서포트 카드"}
            <span className="chars-tab-n">{matched.filter((c) => c.lane === l).length.toLocaleString("ko-KR")}</span>
          </button>
        ))}
      </div>
      <div className="chars">
        <aside className={`filters panel glass${filtersOpen ? " open" : ""}`} aria-label="필터">
          <div className="filters-head">
            <b>필터</b>
            {active && (
              <button type="button" className="btn" onClick={() => setF(EMPTY)}>
                초기화
              </button>
            )}
          </div>
          <div className="fg-static">
            <span>희귀도</span>
            <div className="chips">
              {[3, 2, 1].map((r) => (
                <button key={r} type="button" className="filter-chip" aria-pressed={f.rarity.includes(r)} onClick={() => setF({ ...f, rarity: toggle(f.rarity, r) })}>
                  {RARITY_LABEL[r]}
                </button>
              ))}
            </div>
          </div>
          {lane === "support" && (
            <Group title="서포트 타입">
              <div className="chips">
                {SUPPORT_TYPES.map((t) => (
                  <button key={t.v} type="button" className="filter-chip" aria-pressed={f.types.includes(t.v)} onClick={() => setF({ ...f, types: toggle(f.types, t.v) })}>
                    {t.label}
                  </button>
                ))}
              </div>
            </Group>
          )}
          {lane === "train" && (
            <>
              <Group title="거리 적성 (A 이상)">
                <div className="chips">
                  {DISTANCES.map((d) => (
                    <button key={d.i} type="button" className="filter-chip" aria-pressed={f.distance.includes(d.i)} onClick={() => setF({ ...f, distance: toggle(f.distance, d.i) })}>
                      {d.label}
                    </button>
                  ))}
                </div>
              </Group>
              <Group title="각질 적성 (A 이상)">
                <div className="chips">
                  {STYLES.map((d) => (
                    <button key={d.i} type="button" className="filter-chip" aria-pressed={f.style.includes(d.i)} onClick={() => setF({ ...f, style: toggle(f.style, d.i) })}>
                      {d.label}
                    </button>
                  ))}
                </div>
              </Group>
            </>
          )}
          <Group title="획득 경로">
            <div className="chips">
              {Object.entries(OBTAINED).map(([v, label]) => (
                <button key={v} type="button" className="filter-chip" aria-pressed={f.obtained.includes(v)} onClick={() => setF({ ...f, obtained: toggle(f.obtained, v) })}>
                  {label}
                </button>
              ))}
            </div>
          </Group>
          <Group title="한국 출시">
            <div className="chips">
              {(
                [
                  ["all", "전체"],
                  ["released", "출시"],
                  ["upcoming", "미출시"],
                ] as const
              ).map(([v, label]) => (
                <button key={v} type="button" className="filter-chip" aria-pressed={f.release === v} onClick={() => setF({ ...f, release: v })}>
                  {label}
                </button>
              ))}
            </div>
          </Group>
        </aside>

        <div className="chars-main">
          <div className="chars-bar">
            <SkillSearch
              query={query}
              setQuery={setQuery}
              picked={skills}
              enterPicksFirst={matched.length === 0}
              onPick={(s) => {
                setSkills([...skills, s]);
                setQuery("");
              }}
            />
            <button type="button" className="btn filters-toggle" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
              필터{active ? " 적용 중" : ""}
            </button>
            <div className="seg" role="group" aria-label="정렬">
              <button type="button" aria-pressed={sort === "release"} onClick={() => setSort("release")}>
                출시일순
              </button>
              <button type="button" aria-pressed={sort === "name"} onClick={() => setSort("name")}>
                이름순
              </button>
            </div>
          </div>
          {skills.length > 0 && (
            <div className="chars-skills">
              {skills.map((s) => (
                <button key={s.name} type="button" className="filter-chip" aria-pressed="true" aria-label={`${s.name} 빼기`} onClick={() => setSkills(skills.filter((x) => x !== s))}>
                  <img src={skillArt(s.iconId)} alt="" width={20} height={20} />
                  <span lang={s.untranslated ? "ja" : undefined}>{s.name}</span>
                  <Icon name="close" />
                </button>
              ))}
            </div>
          )}
          <p className="chars-count">{list.length.toLocaleString("ko-KR")}장</p>
          {list.length === 0 ? (
            <div className="panel glass empty chars-empty">
              <p>조건에 맞는 카드가 없습니다.</p>
              {matched.length > 0 && (
                <button type="button" className="btn" onClick={() => switchLane(lane === "train" ? "support" : "train")}>
                  {lane === "train" ? "서포트 카드" : "육성 우마무스메"} {matched.length.toLocaleString("ko-KR")}장 보기
                </button>
              )}
            </div>
          ) : (
            <ul className="chars-grid">
              {list.map((c, i) => (
                <li key={c.href ?? `${c.lane}${c.id}`}>
                  <HoverLink href={c.href ?? `/characters/${c.lane === "train" ? "t" : "s"}${c.id}`} className={`ccard${c.pending ? " pending" : ""}`}>
                    <span className="art">
                      {c.art ? (
                        <img {...fit(c.art, 140)} alt="" loading={i < EAGER_CARDS ? undefined : "lazy"} fetchPriority={i < EAGER_CARDS ? "high" : undefined} />
                      ) : (
                        <span className="art-blank" aria-hidden="true">
                          {c.lane === "train" ? "★".repeat(c.rarity) : ["", "R", "SR", "SSR"][c.rarity]}
                        </span>
                      )}
                      {isUpcoming(c) ? (
                        <span className="badge">예정</span>
                      ) : (
                        isNew(c) && (
                          <span className="badge fresh shine" style={shineDelay(i)}>
                            신규
                          </span>
                        )
                      )}
                    </span>
                    <b>
                      <SupportTypeIcon type={c.supportType} />
                      {c.name}
                    </b>
                    <small>{c.title}</small>
                    {skills.length > 0 && (
                      <span className="chars-how">
                        {skills.map((s) => (
                          <span key={s.name} className="tag">
                            {skills.length > 1 && <img src={skillArt(s.iconId)} alt={s.name} width={14} height={14} />}
                            {s.cards[cardKey(c)]?.join(" · ")}
                          </span>
                        ))}
                      </span>
                    )}
                  </HoverLink>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}
