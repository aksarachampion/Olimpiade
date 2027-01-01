import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute } from "@/server/lib/admin-route";
import { adminAffiliateAction, getAdminAffiliateData } from "@/server/modules/affiliate/service";

export async function GET() {
  return adminRoute(STAFF_ROLES, getAdminAffiliateData);
}

export async function POST(request: Request) {
  return adminRoute(STAFF_ROLES, async (actor) => adminAffiliateAction(actor, await request.json()), 201);
}
