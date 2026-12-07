import { getServerSession } from "@/lib/auth/session";
import { boardBindings, spaceMediaBucket } from "@/lib/job-board/bindings";
import { ApplicationError } from "@/lib/job-board/applications";
import { LOGO_LIMITS, lastCompanyLogo, uploadCompanyLogo } from "@/lib/job-board/company-logos";
import { sameOrigin } from "@/lib/job-board/http";

// The /post-job form's logo field: upload a logo, or find the one this account used last time for the same company.

async function handle(work: (userId: string) => Promise<unknown>) {
  try {
    const session = await getServerSession();
    if (!session) return Response.json({ error: "Sign in to add a logo" }, { status: 401 });
    return Response.json(await work(session.user.id));
  } catch (error) {
    if (error instanceof ApplicationError) return Response.json({ error: error.message }, { status: error.status });
    console.error("Company logo request failed", error);
    return Response.json({ error: "Could not save your logo. Please try again." }, { status: 503 });
  }
}

/** ?company=<name>: the logo on this account's latest listing for that company, or null. */
export const GET = (request: Request) => handle(async userId => {
  const company = new URL(request.url).searchParams.get("company")?.slice(0, 160) ?? "";
  return { file: company.trim() ? await lastCompanyLogo((await boardBindings()).JOB_BOARD, userId, company) : null };
});

/** One image, as multipart form data in the field "file". */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  return handle(async userId => {
    if (Number(request.headers.get("content-length") ?? 0) > LOGO_LIMITS.maxBytes + 64_000) throw new ApplicationError("Logos can be up to 1 MB", 413);
    const file = (await request.formData()).get("file");
    if (!file || typeof file === "string") throw new ApplicationError("Choose an image to upload");
    return { file: await uploadCompanyLogo((await boardBindings()).JOB_BOARD, await spaceMediaBucket(), userId, new Uint8Array(await file.arrayBuffer())) };
  });
}
