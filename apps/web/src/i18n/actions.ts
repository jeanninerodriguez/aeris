"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import {
  cookieMaxAgeSeconds,
  isLocale,
  isTheme,
  localeCookieName,
  themeCookieName,
} from "./config";

// Preferencias de interfaz, no sensibles: sin httpOnly para poder leerlas en cliente si hiciera falta.
const cookieOptions = {
  path: "/",
  maxAge: cookieMaxAgeSeconds,
  sameSite: "lax",
  httpOnly: false,
  secure: process.env.NODE_ENV === "production",
} as const;

export async function setLocale(formData: FormData): Promise<void> {
  const value = formData.get("locale");
  if (!isLocale(value)) return;
  (await cookies()).set(localeCookieName, value, cookieOptions);
  revalidatePath("/", "layout");
}

export async function setTheme(formData: FormData): Promise<void> {
  const value = formData.get("theme");
  if (!isTheme(value)) return;
  (await cookies()).set(themeCookieName, value, cookieOptions);
  revalidatePath("/", "layout");
}
