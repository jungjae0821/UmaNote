import { HoverLink } from "./HoverLink";
import { formatRate } from "@/lib/gachaPool";
import type { Card } from "@/lib/gametora";
import { SupportTypeIcon } from "./SupportTypeIcon";
import { fit } from "@/lib/img";

/** 서포트 카드에 씌우는 게임 등급 테두리: R 은색, SR 금색, SSR 무지개 */
const FRAME = ["", "silver", "gold", "rainbow"] as const;

export function cardHref(c: Card) {
  return `/characters/${c.lane === "train" ? "t" : "s"}${c.id}`;
}

/** 몰루로그 학생 카드 크기의 세로 카드 */
export function PickupCard({
  card,
  rate,
  isNew,
  badge,
}: {
  card: Card;
  rate?: number;
  isNew?: boolean;
  badge?: string;
}) {
  const frame = card.lane === "support" ? FRAME[card.rarity] : undefined;
  return (
    <figure className="ccard">
      <HoverLink href={cardHref(card)} className="art">
        <img {...fit(card.art, 180)} alt="" loading="lazy" />
        {frame && <i className={`frame ${frame}`} aria-hidden />}
        {badge && <span className="badge">{badge}</span>}
      </HoverLink>
      <small title={card.title}>
        {isNew && <em className="new">신규 </em>}
        {card.title}
      </small>
      <b>
        <SupportTypeIcon type={card.supportType} />
        <HoverLink href={cardHref(card)}>{card.name}</HoverLink>
      </b>
      <div className="tags">
        <span className={`tag ${card.lane}`}>{card.lane === "train" ? "육성" : "서포트"}</span>
        {rate !== undefined && <span className="tag">{formatRate(rate)}</span>}
      </div>
    </figure>
  );
}
