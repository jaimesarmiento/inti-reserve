import { eq, like, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { InvitationPreview, PendingInvitation } from "@inti-reserve/shared";
import { client, db, withTenant } from "../db/client";
import { businesses, invitations, user } from "../db/schema";
import { hashToken } from "../lib/tokens";
import { RUN, anonymous, closedWeek, signUp, type Client } from "../test/http";
import type { StaffOut } from "./panel/config";

/**
 * Team invitation integration tests against a real Postgres (RLS applies).
 * Skipped without DATABASE_URL.
 */
describe.skipIf(!process.env.DATABASE_URL)("team invitations", () => {
  const slug = `test-${RUN}-inv`;
  let owner: Client;
  let businessId: string;

  /** Adds a staff member without an account and returns its id. */
  async function addStaff(name: string, role: "staff" | "admin" | "owner" = "staff") {
    const res = await owner.json<{ staff: StaffOut }>("POST", "/api/panel/staff", {
      name,
      role,
      color: "#0ea5e9",
      serviceIds: [],
      weeklyHours: closedWeek,
    });
    expect(res.status).toBe(201);
    return res.body.staff.id;
  }

  async function invite(staffId: string, as: Client = owner) {
    return as.json<{ invitation: PendingInvitation; token: string }>("POST", `/api/panel/staff/${staffId}/invitations`);
  }

  beforeAll(async () => {
    owner = await signUp("inv-owner");
    await owner.json("POST", "/api/account/onboarding", { businessName: "Barbería Invita", slug, ownerName: "Ana" });
    const [biz] = await db.select({ id: businesses.id }).from(businesses).where(eq(businesses.slug, slug));
    businessId = biz!.id;
  });

  afterAll(async () => {
    await db.delete(businesses).where(like(businesses.slug, `test-${RUN}-%`));
    await db.delete(user).where(like(user.email, `%-${RUN}@inti-reserve.test`));
    await client.end();
  });

  describe("creating", () => {
    it("returns the token once and stores only its SHA-256 hash", async () => {
      const staffId = await addStaff("Leo");
      const res = await invite(staffId);
      expect(res.status).toBe(201);
      expect(res.body.token).toMatch(/^[A-Za-z0-9_-]{43}$/);

      const rows = await withTenant(businessId, (tx) =>
        tx.select().from(invitations).where(eq(invitations.id, res.body.invitation.id)),
      );
      expect(rows[0]!.tokenHash).toBe(hashToken(res.body.token));
      expect(JSON.stringify(rows)).not.toContain(res.body.token);
    });

    it("lists pending invitations without exposing tokens", async () => {
      const list = await owner.json<{ invitations: PendingInvitation[] }>("GET", "/api/panel/invitations");
      expect(list.body.invitations.length).toBeGreaterThan(0);
      expect(JSON.stringify(list.body)).not.toMatch(/token/i);
    });

    it("a new link replaces the previous one", async () => {
      const staffId = await addStaff("Mia");
      const first = await invite(staffId);
      const second = await invite(staffId);
      expect((await anonymous().json("GET", `/api/invitations/${first.body.token}`)).status).toBe(410);
      expect((await anonymous().json("GET", `/api/invitations/${second.body.token}`)).status).toBe(200);
    });

    it("cannot invite a staff member who already has an account", async () => {
      const team = await owner.json<{ staff: StaffOut[] }>("GET", "/api/panel/staff");
      const self = team.body.staff.find((s) => s.hasAccount)!;
      expect((await invite(self.id)).status).toBe(409);
    });
  });

  describe("previewing and accepting", () => {
    it("shows business, staff name and role before accepting, without a session", async () => {
      const staffId = await addStaff("Noa");
      const { token } = (await invite(staffId)).body;
      const res = await anonymous().json<{ invitation: InvitationPreview }>("GET", `/api/invitations/${token}`);
      expect(res).toMatchObject({
        status: 200,
        body: { invitation: { businessName: "Barbería Invita", staffName: "Noa", role: "staff" } },
      });
    });

    it("requires a session to accept", async () => {
      const staffId = await addStaff("Oli");
      const { token } = (await invite(staffId)).body;
      expect((await anonymous().json("POST", `/api/invitations/${token}/accept`)).status).toBe(401);
    });

    it("links the account to the staff record, with its role, exactly once", async () => {
      const staffId = await addStaff("Pía");
      const { token } = (await invite(staffId)).body;
      const invitee = await signUp("inv-invitee");

      const accepted = await invitee.json<{ business: { slug: string } }>("POST", `/api/invitations/${token}/accept`);
      expect(accepted).toMatchObject({ status: 200, body: { business: { slug } } });

      const me = await invitee.json<{ businesses: { slug: string; role: string }[] }>("GET", "/api/account/me");
      expect(me.body.businesses).toEqual([expect.objectContaining({ slug, role: "staff" })]);
      // The staff role can read the panel but not change the configuration.
      expect((await invitee.json("GET", "/api/panel/staff")).status).toBe(200);
      expect(
        (
          await invitee.json("POST", "/api/panel/services", {
            name: "X",
            durationMin: 30,
            priceCents: 1,
            depositCents: 0,
            active: true,
          })
        ).status,
      ).toBe(403);

      // Single use: neither the same person nor someone else can reuse it.
      const again = await signUp("inv-second");
      expect((await again.json<{ code: string }>("POST", `/api/invitations/${token}/accept`)).body).toMatchObject({
        code: "USED",
      });
    });

    it("rejects expired and revoked links with 410 and a reason", async () => {
      const expiredId = await addStaff("Quin");
      const expired = (await invite(expiredId)).body;
      await withTenant(businessId, (tx) =>
        tx
          .update(invitations)
          .set({ expiresAt: sql`now() - interval '1 minute'` })
          .where(eq(invitations.id, expired.invitation.id)),
      );
      expect((await anonymous().json<{ code: string }>("GET", `/api/invitations/${expired.token}`)).body).toMatchObject(
        {
          code: "EXPIRED",
        },
      );

      const revokedId = await addStaff("Rai");
      const revoked = (await invite(revokedId)).body;
      expect((await owner.json("DELETE", `/api/panel/invitations/${revoked.invitation.id}`)).status).toBe(204);
      expect((await anonymous().json<{ code: string }>("GET", `/api/invitations/${revoked.token}`)).body).toMatchObject(
        {
          code: "REVOKED",
        },
      );
    });

    it("returns 404 for unknown or malformed tokens", async () => {
      expect((await anonymous().json("GET", "/api/invitations/not-a-token")).status).toBe(404);
      expect((await anonymous().json("GET", `/api/invitations/${"a".repeat(43)}`)).status).toBe(404);
    });

    it("an existing member cannot claim a second seat in the same business", async () => {
      const staffId = await addStaff("Sol");
      const { token } = (await invite(staffId)).body;
      const res = await owner.json<{ code: string }>("POST", `/api/invitations/${token}/accept`);
      expect(res).toMatchObject({ status: 409, body: { code: "ALREADY_MEMBER" } });
    });
  });

  describe("permissions and isolation", () => {
    it("a staff member cannot invite", async () => {
      const staffId = await addStaff("Teo");
      const { token } = (await invite(staffId)).body;
      const member = await signUp("inv-staff");
      await member.json("POST", `/api/invitations/${token}/accept`);
      const target = await addStaff("Uma");
      expect((await invite(target, member)).status).toBe(403);
    });

    it("another business cannot invite or revoke this business's staff", async () => {
      const other = await signUp("inv-other");
      await other.json("POST", "/api/account/onboarding", {
        businessName: "Otro",
        slug: `test-${RUN}-inv-other`,
        ownerName: "Max",
      });
      const staffId = await addStaff("Val");
      const mine = (await invite(staffId)).body;
      expect((await invite(staffId, other)).status).toBe(404);
      expect((await other.json("DELETE", `/api/panel/invitations/${mine.invitation.id}`)).status).toBe(404);
    });
  });

  describe("deactivating", () => {
    it("removes access, keeps the record and revokes pending links", async () => {
      const staffId = await addStaff("Wen");
      const { token } = (await invite(staffId)).body;
      const member = await signUp("inv-leaver");
      await member.json("POST", `/api/invitations/${token}/accept`);
      expect((await member.json("GET", "/api/panel/staff")).status).toBe(200);

      const res = await owner.json<{ active: boolean }>("PATCH", `/api/panel/staff/${staffId}/status`, {
        active: false,
      });
      expect(res).toMatchObject({ status: 200, body: { active: false } });
      expect((await member.json<{ code: string }>("GET", "/api/panel/staff")).body).toMatchObject({
        code: "NO_BUSINESS",
      });

      // Not offered on the public page, but still listed in the panel (history kept).
      const pub = await anonymous().json<{ staff: { id: string }[] }>("GET", `/api/public/${slug}`);
      expect(pub.body.staff.map((s) => s.id)).not.toContain(staffId);
      const team = await owner.json<{ staff: StaffOut[] }>("GET", "/api/panel/staff");
      expect(team.body.staff.find((s) => s.id === staffId)).toMatchObject({ active: false });

      // Reactivating restores access.
      await owner.json("PATCH", `/api/panel/staff/${staffId}/status`, { active: true });
      expect((await member.json("GET", "/api/panel/staff")).status).toBe(200);
    });

    it("cannot deactivate yourself or the last active owner", async () => {
      const team = await owner.json<{ staff: StaffOut[] }>("GET", "/api/panel/staff");
      const self = team.body.staff.find((s) => s.role === "owner")!;
      expect((await owner.json("PATCH", `/api/panel/staff/${self.id}/status`, { active: false })).status).toBe(409);
    });
  });
});
