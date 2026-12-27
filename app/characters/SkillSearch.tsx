"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { SkillIcon } from "@/components/SkillIcon";
import { skillArt } from "@/lib/art";
import { searchSkills, type SkillEntry } from "@/lib/skillSearch";

// 스킬 목록은 검색창을 처음 누를 때 한 번만 받는다
let cache: SkillEntry[] | null = null;

type Props = {
  query: string;
  setQuery: (q: string) => void;
  picked: SkillEntry[];
  onPick: (s: SkillEntry) => void;
  /** 이름이 맞는 카드가 없으면 Enter로 첫 스킬을 고른다 */
  enterPicksFirst: boolean;
};

/** 도감 검색창. 글자는 카드 이름을 바로 거르고, 맞는 스킬은 아래 목록에서 골라 조건으로 건다 */
export function SkillSearch({ query, setQuery, picked, onPick, enterPicksFirst }: Props) {
  const [skills, setSkills] = useState(cache);
  const [status, setStatus] = useState<"idle" | "loading" | "failed">("idle");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const menuRef = useRef<HTMLDivElement>(null);

  const loadSkills = () => {
    if (skills || status === "loading") return;
    setStatus("loading");
    fetch("/api/skills")
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((data: unknown) => {
        if (!Array.isArray(data) || data.length === 0) throw Error("skill list");
        cache = data as SkillEntry[];
        setSkills(cache);
        setStatus("idle");
      })
      .catch(() => setStatus("failed"));
  };

  const results = useMemo(() => (skills ? searchSkills(skills, query).filter((s) => !picked.some((p) => p.name === s.name)) : []), [skills, query, picked]);
  const hasQuery = query.trim() !== "";
  const show = open && hasQuery && (results.length > 0 || (!skills && status !== "idle"));

  useEffect(() => {
    menuRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const choose = (s: SkillEntry) => {
    onPick(s);
    setActive(-1);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    // 한글을 조합하는 중에 누른 Enter·화살표는 글자를 확정하는 데 쓰인다 (사파리는 keyCode 229로만 알려 준다)
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === "Escape" && show) {
      e.preventDefault();
      setOpen(false);
    } else if (e.key === "ArrowDown" && results.length > 0) {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, results.length - 1));
    } else if (e.key === "ArrowUp" && show) {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, -1));
    } else if (e.key === "Enter" && show) {
      const s = results[active] ?? (enterPicksFirst ? results[0] : undefined);
      if (s) {
        e.preventDefault();
        choose(s);
      }
    }
  };

  return (
    <div className="chars-search">
      <label className="search-field">
        <Icon name="search" />
        <span className="sr-only">캐릭터나 스킬 이름으로 찾기</span>
        <input
          className="input"
          value={query}
          placeholder="캐릭터, 스킬 이름"
          autoComplete="off"
          role="combobox"
          aria-expanded={show}
          aria-controls="skill-menu"
          aria-autocomplete="list"
          aria-activedescendant={show && results[active] ? `skill-${active}` : undefined}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActive(-1);
            loadSkills();
          }}
          onFocus={() => {
            setOpen(true);
            loadSkills();
          }}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
        />
      </label>
      {show && (
        // 누르는 동안 입력칸이 초점을 잃어 목록이 먼저 닫히지 않게 한다
        <div className="skill-menu" id="skill-menu" role="listbox" aria-label="스킬" ref={menuRef} onMouseDown={(e) => e.preventDefault()}>
          {!skills && <p>{status === "failed" ? "스킬 목록을 불러오지 못했습니다." : "스킬 불러오는 중"}</p>}
          {results.map((s, i) => (
            <div key={s.name} id={`skill-${i}`} role="option" aria-selected={i === active} className="skill-opt" onMouseEnter={() => setActive(i)} onClick={() => choose(s)}>
              <SkillIcon src={skillArt(s.iconId)} />
              <b lang={s.untranslated ? "ja" : undefined}>{s.name}</b>
              <small>{Object.keys(s.cards).length}장</small>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
