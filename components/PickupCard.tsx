import { HoverLink } from "./HoverLink";
import { formatRate } from "@/lib/gachaPool";
import type { Card } from "@/lib/gametora";
import { SupportTypeIcon } from "./SupportTypeIcon";
import { fit } from "@/lib/img";

const RARITY = { train: ["", "★1", "★2", "★3"], support: ["", "R", "SR", "SSR"] } as const;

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
  const badgeText = badge ?? (card.lane === "support" ? RARITY.support[card.rarity] : undefined);
  return (
    <figure className="ccard">
      <HoverLink href={cardHref(card)} className="art">
        <img {...fit(card.art, 180)} alt="" loading="lazy" />
        {badgeText && <span className="badge">{badgeText}</span>}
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
