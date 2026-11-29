import { z } from "zod";
import { verifyPin, startAdminSession, endAdminSession, isAdmin } from "@/lib/auth";
import { handler, ok, bad, readJson } from "@/lib/http";
import { adminLoginLimiter, clientKey } from "@/lib/loginLimiter";

export const GET = handler(async () => ok({ admin: await isAdmin() }));

export const POST = handler(async (req) => {
  const { pin } = await readJson(req, z.object({ pin: z.string().min(1) }));
  const client = clientKey(req.headers);

  // Counted before bcrypt runs, so locked-out clients cost no CPU and
  // parallel guesses cannot get past the limit.
  const gate = adminLoginLimiter.attempt(client);
  if (!gate.allowed) {
    const retryAfter = Math.ceil(gate.retryAfterMs / 1000);
    return Response.json(
      { error: "too-many-attempts", retryAfter },
      { status: 429, headers: { "retry-after": String(retryAfter) } },
    );
  }

  if (!(await verifyPin(pin))) {
    const after = adminLoginLimiter.check(client);
    if (!after.allowed) {
      console.warn(
        `[auth] admin PIN locked (${after.scope}) for ${Math.ceil(after.retryAfterMs / 1000)} s ` +
          `after repeated failures from ${client}`,
      );
    }
    return bad("wrong-pin", 401);
  }

  adminLoginLimiter.succeeded(client);
  await startAdminSession();
  return ok({ admin: true });
});

export const DELETE = handler(async () => {
  await endAdminSession();
  return ok({ admin: false });
});
