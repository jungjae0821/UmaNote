import type { Metadata } from "next";
import { BreadcrumbJsonLd } from "@/components/JsonLd";
import { pageMeta } from "@/lib/site";
import { HoverLink } from "@/components/HoverLink";
import { notFound, redirect } from "next/navigation";
import { Icon } from "@/components/Icon";
import { Live } from "@/components/Live";
import { SkillCard } from "@/components/SkillCard";
import { SUPPORT_TYPE_LABEL, SupportTypeIcon } from "@/components/SupportTypeIcon";
import { statArt } from "@/lib/art";
import { getCardDetail, type Effect, type Skill, type SupportDetail, type TrainDetail } from "@/lib/cardDetail";
import { formatFull, formatMd, formatTime, SERVER_GAP_DAYS, todayKr, showEstimate } from "@/lib/dates";
import { formatRate } from "@/lib/gachaPool";
import { krRelease, releaseState } from "@/lib/release";
import { cardIndex, getBanners, getCards, getCharacters, getPendingCards, getPredictedReleases, resolvePendingSlug, type Card, type PendingCard } from "@/lib/gametora";
import { IntroVideo } from "@/components/IntroVideo";
import { getGrade, getIntroVideo } from "@/lib/umapyoi";
import { getKrIntroVideo, getVictoryShort } from "@/lib/youtube";
import "./detail.css";
import { endText } from "@/lib/gachaEnd";
import { fit } from "@/lib/img";

// 날짜·픽업이 바뀌는 한국시간 0시·6시·12시·18시에는 /api/revalidate가 비운다. 그 사이에는 다시 그리지 않아 캐시 읽기를 아낀다
export const revalidate = 21600;

// 카드마다 처음 요청될 때 만들어 두고 다음 0시·6시·12시·18시 갱신까지 그대로 쓴다
export function generateStaticParams() {
  return [];
}

async function findCard(id: string, cards?: Card[]): Promise<Card | undefined> {
  const m = /^([ts])(\d+)$/.exec(id);
  if (!m) return undefined;
  const idx = cardIndex(cards ?? (await getCards()));
  return idx.get(m[1] === "t" ? "train" : "support", Number(m[2]));
}

/** 카드 자료가 아직 없는 새 카드 (일본 공식 공지에만 있음). 주소는 /characters/t<ID>(umapyoi가 ID를 먼저 줌) 또는 임시 주소 p<배너>-<순번> */
async function findPending(id: string, cards?: Card[]): Promise<PendingCard | undefined> {
  return (await getPendingCards(cards)).find((p) => p.href === `/characters/${id}`);
}

// card.aptitude 순서 (등급 문자열 배열)
const APTITUDE_NAMES = ["잔디", "더트", "단거리", "마일", "중거리", "장거리", "도주", "선행", "선입", "추입"];

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const found = await findCard(id);
  const pending = found ? undefined : await findPending(id);
  const card = found ?? pending;
  // 탭에는 "이름 | 우마노트"로 보인다 (뒷부분은 layout의 title.template)
  if (!card) return { title: "도감" };
  const kind = card.lane === "train" ? "육성 우마무스메" : "서포트 카드";
  const outfit = card.title ? ` [${card.title}]` : "";
  let detail = "";
  if (found) {
    const parts: string[] = [];
    if (found.supportType) parts.push(`${SUPPORT_TYPE_LABEL[found.supportType]} 서포트`);
    const strong = (found.aptitude ?? []).flatMap((g, i) => (g === "A" || g === "S" ? [APTITUDE_NAMES[i]] : []));
    if (strong.length) parts.push(`A 적성 ${strong.join("·")}`);
    parts.push(found.releaseKr !== null ? `한국서버 ${formatFull(found.releaseKr)} 출시` : "한국서버 출시 예상일");
    detail = ` ${parts.join(", ")}.`;
  } else if (pending) {
    detail = ` 한국서버 픽업 예상 ${formatFull(pending.start)}.`;
  }
  return pageMeta(card.name, `우마무스메 ${kind} ${card.name}${outfit}의 ${card.lane === "train" ? "스킬·적성" : "효과·스킬"} 정보.${detail}`, `/characters/${id}`);
}

/** 육성 카드 ID는 캐릭터 ID × 100 + 의상 순번. 순번 01이 원본 의상, 02부터 이격 */
function isOriginalOutfit(cardId: number): boolean {
  return cardId % 100 === 1;
}

/** 캐릭터 소개 영상. 한국 공식 채널에 같은 영상이 있으면 그것, 없으면 umapyoi의 일본 영상 */
async function introVideo(charId: number, name: string): Promise<string | null> {
  return (await getKrIntroVideo(charId, name)) ?? getIntroVideo(charId);
}

type CardVideo = { id: string; vertical: boolean };

/** 육성 카드 상세의 영상. 원본 의상은 캐릭터 소개 영상(가로), 이격은 승리 포즈 쇼츠(세로) */
async function cardVideo(cardId: number, charId: number, name: string): Promise<CardVideo | null> {
  if (isOriginalOutfit(cardId)) {
    const id = await introVideo(charId, name);
    return id ? { id, vertical: false } : null;
  }
  const id = await getVictoryShort(cardId);
  return id ? { id, vertical: true } : null;
}

const STATS = ["스피드", "스태미나", "파워", "근성", "지능"];
const APTITUDE_GROUPS = [
  { title: "경기장", items: [[0, "잔디"], [1, "더트"]] },
  { title: "거리", items: [[2, "단거리"], [3, "마일"], [4, "중거리"], [5, "장거리"]] },
  { title: "각질", items: [[6, "도주"], [7, "선행"], [8, "선입"], [9, "추입"]] },
] as const;

function SkillList({
  skills,
  label,
  evolutions,
}: {
  skills: Skill[];
  label?: (i: number) => string;
  /** 진화 전 스킬 ID → 진화 스킬. 있으면 진화 전 스킬 바로 아래에 붙인다 */
  evolutions?: Record<number, Skill[]>;
}) {
  if (skills.length === 0) return <p className="sk-none">없음</p>;
  return (
    <ul className="sk-list">
      {skills.map((s, i) => {
        const evos = evolutions?.[s.id] ?? [];
        return (
          <li key={`${s.id}-${i}`} className="sk-item">
            <SkillCard s={s} tag={label?.(i)} />
            {evos.length > 0 && (
              <ul className="sk-evos" aria-label={`${s.name} 진화 스킬`}>
                {evos.map((e) => (
                  <li key={e.id}>
                    <SkillCard s={e} tag="진화" evolved />
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function SkillGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="sk-group">
      <h3>{title}</h3>
      {children}
    </div>
  );
}

function StatHead() {
  return (
    <tr>
      <th />
      {STATS.map((name, i) => (
        <th key={name} scope="col">
          <span className="stype" role="img" aria-label={name} title={name} style={{ backgroundImage: `url(${statArt(i)})` }} />
          <span className="cd-stat-name">{name}</span>
        </th>
      ))}
    </tr>
  );
}

function TrainSections({ d }: { d: TrainDetail }) {
  const hasUpgrade = d.unique.length > 1;
  return (
    <>
      <section>
        <h2 className="section-title">기본 능력치</h2>
        <div className="panel glass cd-scroll">
          <table className="cd-stats">
            <thead>
              <StatHead />
            </thead>
            <tbody>
              {d.stats.map((row) => (
                <tr key={row.star}>
                  <th scope="row">★{row.star}</th>
                  {row.values.map((v, i) => (
                    <td key={i}>{v}</td>
                  ))}
                </tr>
              ))}
              <tr className="cd-growth">
                <th scope="row">성장률</th>
                {d.growth.map((v, i) => (
                  <td key={i}>{v > 0 ? `+${v}%` : "–"}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      <section>
        <h2 className="section-title">적성</h2>
        <div className="panel glass cd-apt">
          {APTITUDE_GROUPS.map((g) => (
            <div key={g.title} className="cd-apt-row">
              <span className="cd-apt-title">{g.title}</span>
              <ul>
                {g.items.map(([i, name]) => {
                  const grade = d.aptitude[i] ?? "–";
                  return (
                    <li key={name}>
                      {name}
                      <b className={`grade grade-${grade.toLowerCase()}`}>{grade}</b>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </section>
      <section>
        <h2 className="section-title">스킬</h2>
        <div className="panel glass sk-panel">
          <SkillGroup title="고유 스킬">
            <SkillList skills={d.unique} label={hasUpgrade ? (i) => (i === 0 ? "★1~2" : "★3 이상") : undefined} />
          </SkillGroup>
          <SkillGroup title="초기 스킬">
            <SkillList skills={d.innate} evolutions={d.evolutions} />
          </SkillGroup>
          <SkillGroup title="각성 스킬">
            <SkillList skills={d.awakening} label={(i) => `Lv${i + 2}`} evolutions={d.evolutions} />
          </SkillGroup>
          <SkillGroup title="이벤트에서 얻는 스킬">
            <SkillList skills={d.event} evolutions={d.evolutions} />
          </SkillGroup>
        </div>
      </section>
    </>
  );
}

function EffectList({ effects }: { effects: Effect[] }) {
  return (
    <dl className="cd-effects">
      {effects.map((e) => (
        <div key={e.name}>
          <dt>{e.name}</dt>
          <dd>{e.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function SupportSections({ d }: { d: SupportDetail }) {
  const u = d.unique;
  return (
    <>
      <section>
        <h2 className="section-title">
          서포트 효과 <span className="tag">Lv{d.maxLevel} 기준</span>
        </h2>
        <div className="panel glass">
          <EffectList effects={d.effects} />
        </div>
      </section>
      {u && u.effects.length > 0 && (
        <section>
          <h2 className="section-title">
            고유 효과 {u.level > 1 && <span className="tag">Lv{u.level}부터</span>}
          </h2>
          <div className="panel glass">
            <EffectList effects={u.effects} />
            {u.hasConditional && <p className="cd-note">이 밖에 조건을 만족하면 발동하는 효과가 있습니다.</p>}
          </div>
        </section>
      )}
      <section>
        <h2 className="section-title">주는 스킬</h2>
        <div className="panel glass sk-panel">
          <SkillGroup title="힌트 스킬">
            <SkillList skills={d.hintSkills} />
          </SkillGroup>
          <SkillGroup title="이벤트에서 얻는 스킬">
            <SkillList skills={d.eventSkills} />
          </SkillGroup>
        </div>
      </section>
    </>
  );
}

export default async function CharacterDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const cards = await getCards();
  const card = await findCard(id, cards);
  if (!card) {
    // 임시 주소인데 카드 ID를 알게 됐으면 정식 주소로 보낸다 (자료가 아직 없으면 정식 주소에서도 기본 틀을 보여 준다)
    const resolved = await resolvePendingSlug(id);
    if (resolved) redirect(`/characters/${resolved.lane === "train" ? "t" : "s"}${resolved.id}`);
    const pending = await findPending(id, cards);
    if (!pending) notFound();
    return <PendingDetail p={pending} />;
  }
  const today = todayKr();
  // 한국서버 일정이 끝난 뒤의 픽업도 보이도록 일본서버 배너를 +476일로 옮겨 붙인다
  const [banners, characters, detail, predicted, grade, video] = await Promise.all([
    getBanners(cards, { jpProjection: true }),
    getCharacters(),
    getCardDetail(card.lane, card.id),
    getPredictedReleases(),
    getGrade(card.charId),
    card.lane === "train" ? cardVideo(card.id, card.charId, card.name) : null,
  ]);
  const appearances = banners.filter((b) => b.lane === card.lane && b.pickups.some((p) => p.card.id === card.id));
  // 첫 출시 배너(신규로 나온 픽업, 없으면 가장 이른 픽업)가 ★3 확률 업이면 한정 육성 우마무스메
  const debut = appearances.find((b) => b.pickups.some((p) => p.card.id === card.id && p.isNew)) ?? appearances[0];
  const limited = card.lane === "train" && !!debut?.star3Up;
  const character = characters.find((c) => c.charId === card.charId);
  const kr = krRelease(card, banners);
  const state = releaseState(kr, Math.floor(Date.now() / 1000));
  // 출시일이 오면 '예정'을 떼고 첫 픽업이 끝날 때까지 '신규'. 일정이 없으면 gametora 예상일(일본서버 +476일, 나무위키와 같은 방식).
  // 예상일이 지났는데 한국 일정이 없으면 믿을 수 없어서 버린다
  const predictedDay = predicted.get(`${card.lane}:${card.id}`);
  const krDay = kr.day ?? (predictedDay !== undefined && predictedDay > today ? predictedDay : null);
  const krEstimated = kr.day === null || kr.estimated;
  const rarity = card.lane === "train" ? `★${card.rarity}` : ["", "R", "SR", "SSR"][card.rarity];
  // 출시일이 픽업 시작일과 같으면 그 픽업이 열리는 시각(보통 12:00)을 붙인다. 배포 카드처럼 픽업이 없으면 날짜만
  const releaseTime = (day: number) => {
    const b = appearances.find((x) => x.start === day);
    return b ? ` ${formatTime(b.startTs)}` : "";
  };

  return (
    <>
      <BreadcrumbJsonLd items={[{ name: "도감", path: "/characters" }, { name: card.name, path: `/characters/${id}` }]} />
      <div className="page-head">
        <HoverLink href="/characters" className="aside-link">
          <Icon name="chevronLeft" />
          도감
        </HoverLink>
      </div>
      <div className="cd-wrap">
        <div className="cd">
          <div className="cd-art glass">
            <img {...fit(card.art, 300)} alt={`${card.name} ${card.title}`} />
          </div>
          <div className="stack">
            <section>
              <p className="cd-title">{card.title}</p>
              <h1 className="cd-name">
                <SupportTypeIcon type={card.supportType} />
                {card.name}
              </h1>
              <div className="tags-row cd-tags">
                <span className={`tag ${card.lane}`}>{card.lane === "train" ? "육성 우마무스메" : "서포트 카드"}</span>
                <span className="tag">{rarity}</span>
                {card.supportType && <span className="tag">{SUPPORT_TYPE_LABEL[card.supportType]}</span>}
                {limited && <span className="tag limited">한정</span>}
                {/* 스토리 이벤트·메인 스토리 보상처럼 가챠 밖에서 얻는 카드 */}
                {card.obtained !== "gacha" && <span className="tag">배포</span>}
                {state === "new" && <span className="tag fresh shine">신규</span>}
              </div>
            </section>
            <div className={video ? "cd-info has-video" : "cd-info"}>
              <dl className="panel glass cd-facts">
                <div>
                  <dt>한국서버 출시</dt>
                  <dd>
                    {state !== "upcoming" ? (
                      `${formatFull(kr.day as number)}${releaseTime(kr.day as number)}`
                    ) : krDay !== null ? (
                      <>
                        {formatFull(krDay)}
                        {releaseTime(krDay)} {showEstimate(krEstimated, krDay) ? "예상" : "예정"}
                        <Live start={krDay} end={krDay} today={today} />
                      </>
                    ) : (
                      "아직 일정 없음"
                    )}
                  </dd>
                </div>
                {card.releaseJp !== null && (
                  <div>
                    <dt>일본서버 출시</dt>
                    <dd>{formatFull(card.releaseJp)}</dd>
                  </div>
                )}
                <div>
                  <dt>생일</dt>
                  <dd>{character ? `${character.birthMonth}월 ${character.birthDay}일` : "정보 없음"}</dd>
                </div>
                {character?.threeSizes && (
                  <div>
                    <dt>쓰리사이즈</dt>
                    <dd>
                      B{character.threeSizes.b} · W{character.threeSizes.w} · H{character.threeSizes.h}
                    </dd>
                  </div>
                )}
                {grade && (
                  <div>
                    <dt>학년</dt>
                    <dd>{grade}</dd>
                  </div>
                )}
                {character?.voice && (
                  <div>
                    <dt>담당 성우</dt>
                    <dd>{character.voice}</dd>
                  </div>
                )}
              </dl>
              {video && (
                <div className={video.vertical ? "cd-video vertical glass" : "cd-video glass"}>
                  <IntroVideo id={video.id} vertical={video.vertical} title={`${card.name} ${video.vertical ? "승리 포즈" : "소개 영상"}`} />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      <div className="stack cd-body">
        {detail?.lane === "train" && <TrainSections d={detail} />}
        {detail?.lane === "support" && <SupportSections d={detail} />}
        {!detail && <p className="panel glass empty">상세 정보를 불러오지 못했습니다.</p>}
        <section>
          <h2 className="section-title">나온 픽업</h2>
          {appearances.length === 0 ? (
            <p className="panel glass empty">한국서버 픽업 기록이 없습니다.</p>
          ) : (
            <ul className="panel glass cd-banners">
              {appearances
                .slice()
                .reverse()
                .map((b) => {
                  const p = b.pickups.find((x) => x.card.id === card.id);
                  return (
                    <li key={b.id}>
                      <HoverLink href={`/futures?banner=${b.id}`}>
                        <img {...fit(b.art ?? card.art, 160)} alt="" loading="lazy" className={b.art ? undefined : "cd-noart"} />
                        <span className="cd-b-main">
                          <b>
                            {formatFull(b.start)} {formatTime(b.startTs)} ~ {endText(b.endUndecided, `${formatMd(b.end)} ${formatTime(b.endTs)}`)}
                          </b>
                          <span className="tags-row">
                            {showEstimate(b.estimated, b.start) && <span className="tag">날짜 예상</span>}
                            {p?.isNew && <span className="tag">신규</span>}
                            {b.paidOnly && <span className="tag">유료 쥬얼 전용</span>}
                            {p && <span className="tag">{formatRate(p.rate)}</span>}
                          </span>
                        </span>
                        {b.end >= today && <Live start={b.start} end={b.end} today={today} />}
                      </HoverLink>
                    </li>
                  );
                })}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

const PENDING_NOTE = "최신 정보를 기다리는 중입니다.";

/** 카드 자료가 들어오기 전의 기본 틀. 들어오면 같은 주소(또는 임시 주소에서 넘어간 정식 주소)가 정식 상세로 바뀐다 */
async function PendingDetail({ p }: { p: PendingCard }) {
  const today = todayKr();
  const pendingVideo = async (): Promise<CardVideo | null> => {
    if (p.lane !== "train" || p.charId === null) return null;
    if (p.id !== null) return cardVideo(p.id, p.charId, p.name);
    // 카드 ID를 아직 모르면 처음 나오는 캐릭터(기존 카드 그림이 없음)만 원본 의상으로 본다
    if (p.art !== null) return null;
    const id = await introVideo(p.charId, p.name);
    return id ? { id, vertical: false } : null;
  };
  const [characters, video] = await Promise.all([getCharacters(), pendingVideo()]);
  const character = p.charId !== null ? characters.find((c) => c.charId === p.charId) : undefined;
  const rarity = p.lane === "train" ? `★${p.rarity}` : ["", "R", "SR", "SSR"][p.rarity];
  const sections = p.lane === "train" ? ["기본 능력치", "적성", "스킬"] : ["서포트 효과", "주는 스킬"];
  return (
    <>
      <BreadcrumbJsonLd items={[{ name: "도감", path: "/characters" }, { name: p.name, path: p.href }]} />
      <div className="page-head">
        <HoverLink href="/characters" className="aside-link">
          <Icon name="chevronLeft" />
          도감
        </HoverLink>
      </div>
      <div className="cd-wrap">
        <div className="cd">
          <div className="cd-art glass cd-pending-art">
            {p.art ? <img {...fit(p.art, 300)} alt="" /> : <span className="cd-pending-rarity">{rarity}</span>}
            <span className="cd-pending-label">{p.lane === "train" ? "새 의상 준비 중" : "새 카드 준비 중"}</span>
          </div>
          <div className="stack">
            <section>
              <p className="cd-title">{p.title}</p>
              <h1 className="cd-name">{p.name}</h1>
              <div className="tags-row cd-tags">
                <span className={`tag ${p.lane}`}>{p.lane === "train" ? "육성 우마무스메" : "서포트 카드"}</span>
                <span className="tag">{rarity}</span>
                {p.isNew && <span className="tag fresh shine">신규</span>}
                <span className="tag">정보 준비 중</span>
              </div>
            </section>
            <div className={video ? "cd-info has-video" : "cd-info"}>
              <dl className="panel glass cd-facts">
                <div>
                  <dt>한국서버 출시</dt>
                  <dd>
                    {formatFull(p.start)} {formatTime(p.startTs)} {showEstimate(true, p.start) ? "예상" : "예정"}
                    <Live start={p.start} end={p.start} today={today} />
                  </dd>
                </div>
                <div>
                  <dt>일본서버 출시</dt>
                  <dd>{formatFull(p.start - SERVER_GAP_DAYS)}</dd>
                </div>
                <div>
                  <dt>생일</dt>
                  <dd>{character ? `${character.birthMonth}월 ${character.birthDay}일` : "정보 없음"}</dd>
                </div>
                {character?.voice && (
                  <div>
                    <dt>담당 성우</dt>
                    <dd>{character.voice}</dd>
                  </div>
                )}
              </dl>
              {video && (
                <div className={video.vertical ? "cd-video vertical glass" : "cd-video glass"}>
                  <IntroVideo id={video.id} vertical={video.vertical} title={`${p.name} ${video.vertical ? "승리 포즈" : "소개 영상"}`} />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      <div className="stack cd-body">
        {sections.map((title) => (
          <section key={title}>
            <h2 className="section-title">{title}</h2>
            <p className="panel glass empty">{PENDING_NOTE}</p>
          </section>
        ))}
        <section>
          <h2 className="section-title">나온 픽업</h2>
          <ul className="panel glass cd-banners">
            <li>
              <HoverLink href={`/futures?banner=${p.bannerId}`}>
                {p.bannerArt && <img {...fit(p.bannerArt, 160)} alt="" loading="lazy" />}
                <span className="cd-b-main">
                  <b>
                    {formatFull(p.start)} {formatTime(p.startTs)} ~ {endText(p.endUndecided, `${formatMd(p.end)} ${formatTime(p.endTs)}`)}
                  </b>
                  <span className="tags-row">
                    {showEstimate(true, p.start) && <span className="tag">날짜 예상</span>}
                    {p.isNew && <span className="tag">신규</span>}
                  </span>
                </span>
                {p.end >= today && <Live start={p.start} end={p.end} today={today} />}
              </HoverLink>
            </li>
          </ul>
        </section>
      </div>
    </>
  );
}
