import { notFound, redirect } from "next/navigation";
import { homePathForRoles, LOGIN_PATH } from "@/lib/access";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

// «/» solo reparte: sin sesión a /login; con sesión, a su inicio por rol.
export default async function Root() {
  const session = await getSession();
  if (!session) redirect(LOGIN_PATH);
  const home = homePathForRoles(session.roles);
  if (!home) notFound(); // sesión sin ningún rol útil: no hay zona que enseñar
  redirect(home);
}
