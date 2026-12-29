import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getMobileAuthUser } from "@/lib/mobile-auth";

// Never let an invalid Bearer request inherit a browser session.
export async function customerSession(req?: Request) {
  const authorization = req?.headers?.get("authorization");
  if (!authorization) return getServerSession(authOptions);
  if (!authorization.startsWith("Bearer ")) return null;
  const user = await getMobileAuthUser(new Request("https://localhost/", { headers: { authorization } }));
  return user ? { user } : null;
}
