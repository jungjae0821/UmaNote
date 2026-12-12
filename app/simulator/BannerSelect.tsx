"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { formatFull, formatMd, monthOf } from "@/lib/dates";
import { fit } from "@/lib/img";
import "@/components/PickDialog.css";

export type BannerOption = {
  id: number;
  title: string;
  /** 시작·종료일 (한국 날짜 수) */
  start: number;
  end: number;
  art: string | null;
  /** 배너 그림이 없을 때 대신 보여 줄 픽업 얼굴 */
  faces: string[];
  tags: string[];
  /** 지금 열려 있는 배너 */
  live: boolean;
  /** 검색에 쓰는 이름들 */
  search: string;
};

const norm = (s: string) => s.toLowerCase().replace(/\s/g, "");
const period = (o: BannerOption) => `${formatFull(o.start)} ~ ${formatMd(o.end)}`;

function Art({ o, width }: { o: BannerOption; width: number }) {
  return o.art ? (
    <img {...fit(o.art, width)} alt="" loading="lazy" />
  ) : (
    <span className="art-fallback" aria-hidden="true">
      {o.faces.slice(0, 4).map((f) => (
        <img key={f} {...fit(f, 96)} alt="" loading="lazy" />
      ))}
    </span>
  );
}

/** 배너 박스 안의 배너 바꾸기 버튼. 누르면 배너 그림 카드로 고르는 창이 열린다 */
export function BannerSelect({ lane, selected, options }: { lane: string; selected: number; options: BannerOption[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);

  return (
    <>
      <button type="button" className="btn sim-select-btn" onClick={() => setOpen(true)} aria-haspopup="dialog">
        배너 바꾸기
      </button>
      <dialog
        ref={ref}
        className="pick-dialog glass"
        aria-labelledby="banner-pick-title"
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === ref.current) setOpen(false);
        }}
      >
        {open && <PickerBody lane={lane} selected={selected} options={options} onClose={() => setOpen(false)} />}
      </dialog>
    </>
  );
}

function PickerBody({ lane, selected, options, onClose }: { lane: string; selected: number; options: BannerOption[]; onClose: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const listRef = useRef<HTMLDivElement>(null);

  const months = useMemo(() => {
    const q = norm(query);
    const groups = new Map<string, BannerOption[]>();
    for (const o of options) {
      if (q && !norm(o.search).includes(q)) continue;
      const { y, m } = monthOf(o.start);
      const key = `${y}년 ${m}월`;
      const group = groups.get(key);
      if (group) group.push(o);
      else groups.set(key, [o]);
    }
    return [...groups];
  }, [options, query]);

  // 처음 열 때 지금 배너가 보이는 곳에서 시작한다
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>('[aria-current="true"]')?.scrollIntoView({ block: "center" });
  }, []);

  const choose = (id: number) => {
    onClose();
    if (id !== selected) router.push(`/simulator?lane=${lane}&banner=${id}`);
  };

  return (
    <>
      <div className="pick-head">
        <div className="pick-title">
          <h2 id="banner-pick-title">배너 고르기</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="닫기">
            <Icon name="close" />
          </button>
        </div>
        <input className="input" type="search" autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="캐릭터 이름 검색" aria-label="배너 검색" />
      </div>

      <div className="pick-list" ref={listRef}>
        {months.length === 0 && <p className="empty">맞는 배너가 없습니다.</p>}
        {months.map(([month, list]) => (
          <section key={month}>
            <h3>{month}</h3>
            <ul>
              {list.map((o) => {
                const on = o.id === selected;
                return (
                  <li key={o.id}>
                    <button type="button" className="pick-card" aria-current={on || undefined} onClick={() => choose(o.id)}>
                      <span className="pick-art">
                        <Art o={o} width={300} />
                      </span>
                      {on && (
                        <span className="pick-check" aria-hidden="true">
                          <Icon name="check" />
                        </span>
                      )}
                      <span className="pick-body">
                        <b>{o.title}</b>
                        <span className="pick-meta">
                          {o.live && <span className="tag pick-live">진행 중</span>}
                          {o.tags.map((t) => (
                            <span key={t} className="tag">
                              {t}
                            </span>
                          ))}
                          <span className="pick-date">{period(o)}</span>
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
    </>
  );
}
