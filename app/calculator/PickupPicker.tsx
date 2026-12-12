"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { pickupLabel, type ViewBanner } from "@/lib/bannerView";
import { formatMd, formatPickupDday, monthOf, showEstimate, weekday } from "@/lib/dates";
import type { Lane } from "@/lib/gametora";
import { fit } from "@/lib/img";
import "@/components/PickDialog.css";

const LANES: { value: Lane | null; label: string }[] = [
  { value: null, label: "전체" },
  { value: "train", label: "육성" },
  { value: "support", label: "서포트" },
];
const norm = (s: string) => s.toLowerCase().replace(/\s/g, "");

type Props = {
  open: boolean;
  onClose: () => void;
  targets: ViewBanner[];
  today: number;
  chosenIds: Set<number>;
  wishIds: Set<number>;
  onToggle: (id: number) => void;
};

/** 계산할 픽업을 배너 그림으로 보고 여러 개 고르는 창 */
export function PickupPicker({ open, onClose, ...rest }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="pick-dialog glass"
      aria-labelledby="pick-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {open && <PickerBody onClose={onClose} {...rest} />}
    </dialog>
  );
}

function PickerBody({ onClose, targets, today, chosenIds, wishIds, onToggle }: Omit<Props, "open">) {
  const [lane, setLane] = useState<Lane | null>(null);
  const [wishOnly, setWishOnly] = useState(false);
  const [query, setQuery] = useState("");

  const months = useMemo(() => {
    const q = norm(query);
    const list = targets
      .filter((b) => (lane === null || b.lane === lane) && (!wishOnly || wishIds.has(b.id)))
      .filter((b) => !q || [pickupLabel(b, 99), ...b.pickups.map((p) => p.title), ...b.pickupNames.map((p) => p.title)].some((s) => norm(s ?? "").includes(q)))
      .sort((a, b) => a.start - b.start || a.id - b.id);
    const groups = new Map<string, ViewBanner[]>();
    for (const b of list) {
      const { y, m } = monthOf(b.start);
      const key = `${y}년 ${m}월`;
      const group = groups.get(key);
      if (group) group.push(b);
      else groups.set(key, [b]);
    }
    return [...groups];
  }, [targets, lane, wishOnly, wishIds, query]);

  return (
    <>
      <div className="pick-head">
        <div className="pick-title">
          <h2 id="pick-title">픽업 고르기</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="닫기">
            <Icon name="close" />
          </button>
        </div>
        <input className="input" type="search" autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="캐릭터 이름 검색" aria-label="픽업 검색" />
        <div className="pick-filters" role="group" aria-label="픽업 종류">
          {LANES.map((l) => (
            <button key={l.label} type="button" className="filter-chip" aria-pressed={lane === l.value} onClick={() => setLane(l.value)}>
              {l.label}
            </button>
          ))}
          {wishIds.size > 0 && (
            <button type="button" className="filter-chip" aria-pressed={wishOnly} onClick={() => setWishOnly(!wishOnly)}>
              찜 {wishIds.size}
            </button>
          )}
        </div>
      </div>

      <div className="pick-list">
        {months.length === 0 && <p className="empty">맞는 픽업이 없습니다.</p>}
        {months.map(([month, list]) => (
          <section key={month}>
            <h3>{month}</h3>
            <ul>
              {list.map((b) => {
                const on = chosenIds.has(b.id);
                return (
                  <li key={b.id}>
                    <button type="button" className="pick-card" aria-pressed={on} onClick={() => onToggle(b.id)}>
                      <span className="pick-art">
                        {b.art ? (
                          <img {...fit(b.art, 300)} alt="" loading="lazy" />
                        ) : (
                          <span className="art-fallback" aria-hidden="true">
                            {b.pickups.slice(0, 4).map((p) => (
                              <img key={p.id} {...fit(p.art, 96)} alt="" loading="lazy" />
                            ))}
                          </span>
                        )}
                      </span>
                      <span className="pick-check" aria-hidden="true">
                        {on && <Icon name="check" />}
                      </span>
                      <span className="pick-body">
                        <b>{pickupLabel(b)}</b>
                        <span className="pick-meta">
                          <span className={`tag ${b.lane}`}>{b.lane === "train" ? "육성" : "서포트"}</span>
                          {b.selectPickup && <span className="tag">셀렉트</span>}
                          {b.freePulls > 0 && <span className="tag">무료 {b.freePulls}회</span>}
                          {showEstimate(b.estimated, b.start) && <span className="tag">날짜 예상</span>}
                          {wishIds.has(b.id) && <span className="tag pick-wish">찜</span>}
                          <span className="pick-date">
                            {formatMd(b.start)} ({weekday(b.start)}) · {formatPickupDday(b.start, b.end, today)}
                          </span>
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>

      <div className="pick-foot">
        <span aria-live="polite">{chosenIds.size}개 선택</span>
        <button type="button" className="btn primary" onClick={onClose}>
          완료
        </button>
      </div>
    </>
  );
}
