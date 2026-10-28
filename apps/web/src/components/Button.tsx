import type { ButtonHTMLAttributes } from "react";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement>;

const BASE = "touch-target rounded-md bg-action px-4 text-body font-semibold text-on-action";

export function Button({ className = "", type = "button", ...props }: ButtonProps) {
  return <button type={type} className={`${BASE} ${className}`.trim()} {...props} />;
}
