// 카드 자료가 아직 없는 새 카드의 상세 기본 틀
import { BreadcrumbJsonLd } from "@/components/JsonLd";
import { HoverLink } from "@/components/HoverLink";
import { Icon } from "@/components/Icon";
import { Live } from "@/components/Live";
import { formatFull, formatMd, formatTime, SERVER_GAP_DAYS, todayKr, showEstimate } from "@/lib/dates";
import { getCharacters, type PendingCard } from "@/lib/gametora";
import { IntroVideo } from "@/components/IntroVideo";
import { endText } from "@/lib/gachaEnd";
import { fit } from "@/lib/img";
import { cardVideo, introVideo, type CardVideo } from "./cardVideo";

const PENDING_NOTE = "최신 정보를 기다리는 중입니다.";

/** 카드 자료가 들어오기 전의 기본 틀. 들어오면 같은 주소(또는 임시 주소에서 넘어간 정식 주소)가 정식 상세로 바뀐다 */
export async function PendingDetail({ p }: { p: PendingCard }) {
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
                    <Live start={p.start} end={p.start} today={today} startTs={p.startTs} startOnly />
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
                {p.end >= today && <Live start={p.start} end={p.end} today={today} startTs={p.startTs} endTs={p.endTs} />}
              </HoverLink>
            </li>
          </ul>
        </section>
      </div>
    </>
  );
}
