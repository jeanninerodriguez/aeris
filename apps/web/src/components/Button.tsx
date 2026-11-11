import Link from "next/link";
import type { ButtonHTMLAttributes, ComponentProps } from "react";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement>;

const BASE = "touch-target rounded-md bg-action px-4 text-body font-semibold text-on-action";

export function Button({ className = "", type = "button", ...props }: ButtonProps) {
  return <button type={type} className={`${BASE} ${className}`.trim()} {...props} />;
}

// Enlace con el aspecto del botón principal (alta de elementos, volver al inicio...).
export function ButtonLink({ className = "", ...props }: ComponentProps<typeof Link>) {
  return (
    <Link
      className={`${BASE} inline-flex items-center justify-center ${className}`.trim()}
      {...props}
    />
  );
}
