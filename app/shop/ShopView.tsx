"use client";

import { HoverLink } from "@/components/HoverLink";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { SupportTypeIcon } from "@/components/SupportTypeIcon";
import { formatFull, relative, showEstimate } from "@/lib/dates";
import type { Lane } from "@/lib/gametora";
import type { ShopItem } from "@/lib/shop";
import { cardsForRule, type ScopeCard } from "@/lib/shopScope";
import { useToday } from "@/lib/useToday";
import { endText } from "@/lib/gachaEnd";
import { fit } from "@/lib/img";
import { readStored, writeStored } from "@/lib/storage";
import { onTabListKeyDown } from "@/components/tabKeys";

const KEY = "umanote:shop:v1";
const LANES: { value: Lane; label: string }[] = [
  { value: "train", label: "육성 우마무스메" },
  { value: "support", label: "서포트 카드" },
];

/** 끝난 날: 종료일이 없으면 시작일 하루짜리로 본다 */
const lastDay = (i: ShopItem) => i.endKr ?? i.startKr;

/** 남은 기간 (진행 중·예정만) */
function Remain({ item, today }: { item: ShopItem; today: number }) {
  if (lastDay(item) < today) return null;
  const r = relative(item.startKr, lastDay(item), today);
  return <span className={`chip${r.urgent ? " urgent" : ""}`}>{r.text}</span>;
}

function Tags({ item }: { item: ShopItem }) {
  const estimate = showEstimate(!item.krConfirmed, item.startKr);
  if (item.count <= 1 && !estimate) return null;
  return (
    <span className="shop-tags">
      {item.count > 1 && <span className="tag">{item.count}장</span>}
      {estimate && <span className="tag">날짜 예상</span>}
    </span>
  );
}

// 원화 금액(3만원, 10만원)과 유료 쥬얼 금액(유료 쥬얼 1,500개)
const PRICE = /(\d[\d,]*만?\s?원|유료 쥬얼 [\d,]+개)/;

/** 구매 조건 문구에서 가격 부분만 강조한다 */
function HowText({ how }: { how: string }) {
  return (
    <>
      {how.split(PRICE).map((part, i) =>
        i % 2 === 1 ? (
          <strong key={i} className="shop-price">
            {part}
          </strong>
        ) : (
          part
        ),
      )}
    </>
  );
}

function ItemRow({ item, today, onOpen }: { item: ShopItem; today: number; onOpen: () => void }) {
  return (
    <li>
      <button type="button" className="shop-item" onClick={onOpen}>
        <div className="shop-date">
          <b>{formatFull(item.startKr)}</b>
          {item.endKr !== null && item.endKr !== item.startKr && <span>~ {endText(item.endUndecided, formatFull(item.endKr))}</span>}
        </div>
        <div className="shop-body">
          <div className="shop-head">
            <b className="shop-name" title={item.nameJp}>
              {item.name}
            </b>
            <Remain item={item} today={today} />
          </div>
          <p className="shop-how">
            <span>
              <HowText how={item.how} />
            </span>
            <Tags item={item} />
          </p>
          <p className="shop-scope">
            <span>
              {item.kind === "select" ? "고를 수 있는 카드" : "나오는 카드"} · {item.scope ?? "범위 정보 없음"}
            </span>
            {item.rules && <Icon name="chevronRight" />}
          </p>
        </div>
      </button>
    </li>
  );
}

/** 두 박스 높이를 맞추려고 처음에는 이만큼만 보여 주고, 나머지는 더보기로 펼친다 */
const PAGE = 6;

/** 앞의 몇 개만 보여 주고 더보기로 PAGE개씩 늘리는 목록 */
function PagedList({ items, today, onOpen, className }: { items: ShopItem[]; today: number; onOpen: (i: ShopItem) => void; className?: string }) {
  const [count, setCount] = useState(PAGE);
  const rest = items.length - count;
  return (
    <>
      <ol className={`shop-list${className ? ` ${className}` : ""}`}>
        {items.slice(0, count).map((i) => (
          <ItemRow key={i.id} item={i} today={today} onOpen={() => onOpen(i)} />
        ))}
      </ol>
      {rest > 0 ? (
        <button type="button" className="btn shop-more-btn" onClick={() => setCount((n) => n + PAGE)}>
          더보기 ({rest}개 남음)
        </button>
      ) : (
        items.length > PAGE && (
          <button type="button" className="btn shop-more-btn" onClick={() => setCount(PAGE)}>
            접기
          </button>
        )
      )}
    </>
  );
}

function ShopColumn({ title, items, today, onOpen }: { title: string; items: ShopItem[]; today: number; onOpen: (i: ShopItem) => void }) {
  const [showPast, setShowPast] = useState(false);
  const upcoming = items.filter((i) => lastDay(i) >= today);
  // 지난 상품은 최근 것부터
  const past = items.filter((i) => lastDay(i) < today).reverse();
  return (
    <section className="panel glass shop-col" aria-labelledby={`shop-${title}`}>
      <div className="side-head">
        <h2 id={`shop-${title}`}>{title}</h2>
        <span className="shop-count">진행·예정 {upcoming.length}</span>
      </div>
      {upcoming.length === 0 ? <p className="empty">진행 중이거나 예정된 상품이 없습니다.</p> : <PagedList items={upcoming} today={today} onOpen={onOpen} />}
      {past.length > 0 && (
        <div className="shop-past-wrap">
          <button type="button" className="btn shop-past-btn" aria-expanded={showPast} onClick={() => setShowPast((v) => !v)}>
            지난 상품 {past.length}개 {showPast ? "접기" : "보기"}
          </button>
          {showPast && <PagedList items={past} today={today} onOpen={onOpen} className="shop-past" />}
        </div>
      )}
    </section>
  );
}

/** 상품을 누르면 뜨는 범위 팝업: 고를 수 있는(나오는) ★3·SSR 카드 목록 */
function ScopeDialog({ item, cards, today, onClose }: { item: ShopItem | null; cards: ScopeCard[]; today: number; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (item && !d.open) d.showModal();
    if (!item && d.open) d.close();
    setQuery("");
  }, [item]);

  const groups = useMemo(() => (item?.rules ?? []).map((r) => ({ rule: r, list: cardsForRule(cards, item!.lane, r) })), [item, cards]);
  const q = query.trim().toLowerCase();
  const total = new Set(groups.flatMap((g) => g.list.map((c) => c.id))).size;
  const top = item?.lane === "train" ? "★3" : "SSR";

  return (
    <dialog
      ref={ref}
      className="shop-dialog glass"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-label="상품 범위"
    >
      {item && (
        <>
          <div className="sd-head">
            <div>
              <div className="sd-tags">
                <Tags item={item} />
                <Remain item={item} today={today} />
              </div>
              <h2>{item.name}</h2>
              <p className="sd-dates">
                {formatFull(item.startKr)}
                {item.endKr !== null && item.endKr !== item.startKr && ` ~ ${endText(item.endUndecided, formatFull(item.endKr))}`}
              </p>
              <p className="sd-how">
                <HowText how={item.how} />
              </p>
            </div>
            <button type="button" className="icon-btn sd-close" onClick={onClose} aria-label="닫기">
              <Icon name="close" />
            </button>
          </div>

          <div className="sd-body">
            <p className="sd-scope">
              <b>{item.kind === "select" ? "고를 수 있는 카드" : "나오는 카드"}</b> {item.scope ?? "범위 정보 없음"}
            </p>
            {item.rules ? (
              <>
                {item.rules.some((r) => r.note) && <p className="sd-note">{item.rules.find((r) => r.note)?.note}</p>}
                {total > 12 && (
                  <input className="input sd-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="이름·의상으로 찾기" aria-label="카드 찾기" />
                )}
                {groups.map(({ rule, list }, gi) => {
                  const shown = q ? list.filter((c) => `${c.name} ${c.title}`.toLowerCase().includes(q)) : list;
                  const label = rule.label ?? (groups.length > 1 ? (item.scope?.split(" / ")[gi] ?? `묶음 ${gi + 1}`) : null);
                  return (
                    <section key={gi} className="sd-group">
                      <h3>
                        {label ? `${label} · ` : ""}
                        {top} {list.length}
                        {item.lane === "train" ? "명" : "장"}
                      </h3>
                      {list.length === 0 ? (
                        <p className="empty">카드 자료에서 맞는 카드를 찾지 못했습니다.</p>
                      ) : (
                        <ul className="sd-cards">
                          {shown.map((c) => (
                            <li key={c.id}>
                              <HoverLink href={`/characters/${c.lane === "train" ? "t" : "s"}${c.id}`} title={`${c.name} ${c.title}`}>
                                <img {...fit(c.art, 128)} alt="" loading="lazy" />
                                <span>
                                  <SupportTypeIcon type={c.supportType} />
                                  {c.name}
                                </span>
                                <small>{c.title}</small>
                              </HoverLink>
                            </li>
                          ))}
                          {shown.length === 0 && <li className="empty">찾는 카드가 없습니다.</li>}
                        </ul>
                      )}
                    </section>
                  );
                })}
                <p className="sd-note">날짜는 일본서버 출시일에 476일을 더한 한국 기준입니다. 한국서버에서 실제로 {item.kind === "select" ? "고를 수 있는" : "나오는"} 범위는 한국 공지를 따릅니다.</p>
              </>
            ) : (
              <p className="sd-note">
                {item.scope
                  ? "의상 종류나 게임 안에서만 공개된 목록으로 정해지는 범위라 카드 목록으로 보여 드리지 못합니다."
                  : "고를 수 있는(나오는) 범위가 공개된 자료에 없습니다."}
              </p>
            )}
            {/* 카드 목록으로 범위를 보여 주는 상품은 출처를 따로 적지 않는다 */}
            {!item.rules && (
              <p className="sd-src">
                출처{" "}
                {item.url ? (
                  <a href={item.url} target="_blank" rel="noreferrer">
                    {item.sourceLabel}
                    <Icon name="external" />
                  </a>
                ) : (
                  item.sourceLabel
                )}
              </p>
            )}
          </div>
        </>
      )}
    </dialog>
  );
}

export function ShopView({ items, cards, today: serverToday }: { items: ShopItem[]; cards: ScopeCard[]; today: number }) {
  const today = useToday(serverToday);
  const [lane, setLane] = useState<Lane>("train");
  const [open, setOpen] = useState<ShopItem | null>(null);

  useEffect(() => {
    // 저장소를 못 쓰면 기본 탭
    const v = readStored(KEY);
    if (v === "train" || v === "support") setLane(v);
  }, []);
  const pick = (l: Lane) => {
    setLane(l);
    // 저장소를 못 쓰면 이번 방문 동안만 기억한다
    writeStored(KEY, l);
  };

  const ofLane = items.filter((i) => i.lane === lane);
  return (
    <div className="shop">
      <div className="seg shop-tabs" role="tablist" aria-label="상품 종류" onKeyDown={onTabListKeyDown}>
        {LANES.map((l) => (
          <button key={l.value} type="button" role="tab" aria-selected={l.value === lane} tabIndex={l.value === lane ? 0 : -1} onClick={() => pick(l.value)}>
            {l.label}
          </button>
        ))}
      </div>
      <div className="shop-grid">
        <ShopColumn key={`${lane}-select`} title={lane === "train" ? "★3 선택권" : "SSR 선택권"} items={ofLane.filter((i) => i.kind === "select")} today={today} onOpen={setOpen} />
        <ShopColumn key={`${lane}-random`} title={lane === "train" ? "★3 랜덤뽑기권" : "SSR 랜덤뽑기권"} items={ofLane.filter((i) => i.kind === "random")} today={today} onOpen={setOpen} />
      </div>
      <ScopeDialog item={open} cards={cards} today={today} onClose={() => setOpen(null)} />
    </div>
  );
}
