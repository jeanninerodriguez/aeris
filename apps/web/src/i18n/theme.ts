import { cookies } from "next/headers";
import { defaultTheme, isTheme, themeCookieName, type Theme } from "./config";

export async function getCurrentTheme(): Promise<Theme> {
  const stored = (await cookies()).get(themeCookieName)?.value;
  return isTheme(stored) ? stored : defaultTheme;
}
