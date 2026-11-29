import Link from "next/link";
import { CARD_CLASS, CARD_LINK_CLASS } from "./card-styles";

type ItemCardProps = {
  href?: string;
  title: string;
  lines: Array<string | null | undefined>;
};

// Tarjeta apilable de una lista (en móvil, una bajo otra; sin tablas anchas).
export function ItemCard({ href, title, lines }: Readonly<ItemCardProps>) {
  const body = (
    <>
      <span className="block font-semibold break-words">{title}</span>
      {lines
        .filter((line): line is string => Boolean(line))
        .map((line) => (
          <span key={line} className="block text-body-sm text-ink-muted break-words">
            {line}
          </span>
        ))}
    </>
  );
  return (
    <li>
      {href ? (
        <Link href={href} className={CARD_LINK_CLASS}>
          {body}
        </Link>
      ) : (
        <div className={CARD_CLASS}>{body}</div>
      )}
    </li>
  );
}
