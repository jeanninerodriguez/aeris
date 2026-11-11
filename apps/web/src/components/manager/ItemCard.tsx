import Link from "next/link";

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
        <Link
          href={href}
          className="touch-target block rounded-lg border border-line bg-surface-raised p-4 hover:border-border-control"
        >
          {body}
        </Link>
      ) : (
        <div className="rounded-lg border border-line bg-surface-raised p-4">{body}</div>
      )}
    </li>
  );
}
