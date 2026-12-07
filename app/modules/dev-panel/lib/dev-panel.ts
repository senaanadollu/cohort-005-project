import { eq } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import type * as schema from "~/db/schema";
import { users, type UserRole } from "~/db/schema";
import { COUNTRIES, getCountryTierInfo } from "~/lib/ppp";
import { getCurrentUserId, getDevCountry } from "~/lib/session";

export type Db = BetterSQLite3Database<typeof schema>;

export type DevUser = {
  id: number;
  name: string;
  role: UserRole;
};

const devUserColumns = { id: users.id, name: users.name, role: users.role };

export async function loadDevPanel(db: Db, request: Request) {
  const currentUserId = await getCurrentUserId(request);
  const currentUser: DevUser | null = currentUserId
    ? (db
        .select(devUserColumns)
        .from(users)
        .where(eq(users.id, currentUserId))
        .get() ?? null)
    : null;
  const devCountry = await getDevCountry(request);

  return {
    users: db.select(devUserColumns).from(users).all() satisfies DevUser[],
    currentUser,
    devCountry,
    countryTierInfo: getCountryTierInfo(devCountry),
    countries: COUNTRIES,
  };
}
