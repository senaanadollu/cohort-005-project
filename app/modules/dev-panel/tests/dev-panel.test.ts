import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb, seedBaseData, type TestDb } from "~/test/setup";
import { UserRole } from "~/db/schema";
import { COUNTRIES, getCountryTierInfo } from "~/lib/ppp";
import { setCurrentUserId, setDevCountry } from "~/lib/session";
import { createDevPanel } from "../index.server";

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
});

function makeRequest(cookie?: string) {
  return new Request("http://localhost:3000/", {
    headers: cookie ? { Cookie: cookie } : {},
  });
}

function cookieFrom(setCookie: string) {
  return setCookie.split(";")[0];
}

async function requestAs(userId: number, devCountry?: string) {
  let cookie = cookieFrom(await setCurrentUserId(makeRequest(), userId));
  if (devCountry) {
    cookie = cookieFrom(await setDevCountry(makeRequest(cookie), devCountry));
  }
  return makeRequest(cookie);
}

function load(request: Request) {
  return createDevPanel(db).load(request);
}

describe("dev panel", () => {
  it("lists every user by id, name and role", async () => {
    const panel = await load(makeRequest());

    expect(panel.users).toEqual([
      {
        id: base.user.id,
        name: "Test User",
        role: UserRole.Student,
      },
      {
        id: base.instructor.id,
        name: "Test Instructor",
        role: UserRole.Instructor,
      },
    ]);
  });

  it("has no current user or dev country when signed out", async () => {
    const panel = await load(makeRequest());

    expect(panel.currentUser).toBeNull();
    expect(panel.devCountry).toBeNull();
    expect(panel.countryTierInfo).toEqual(getCountryTierInfo(null));
    expect(panel.countries).toBe(COUNTRIES);
  });

  it("gives the signed-in user and their dev country's tier", async () => {
    const panel = await load(await requestAs(base.instructor.id, "IN"));

    expect(panel.currentUser).toEqual({
      id: base.instructor.id,
      name: "Test Instructor",
      role: UserRole.Instructor,
    });
    expect(panel.devCountry).toBe("IN");
    expect(panel.countryTierInfo).toEqual(getCountryTierInfo("IN"));
  });

  it("has no current user when the session points at a missing user", async () => {
    const panel = await load(await requestAs(9999));

    expect(panel.currentUser).toBeNull();
  });
});
