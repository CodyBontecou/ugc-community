import * as z from "zod";
import { ApplicationError } from "@/lib/job-board/applications";
import { readBody } from "@/lib/job-board/http";
import { creatorRoute, portfolioBucket as mediaBucket } from "@/lib/job-board/community-http";
import { ownBrand, removeProfileImage, saveProfileImage, setAccent } from "@/lib/job-board/profile-brand";
import { PROFILE_IMAGE, type ProfileImageKind } from "@/lib/job-board/profile-brand-shared";

/**
 * The creator's brand kit. GET: photo, header, accent. PUT {accent}: set or clear the accent.
 * POST multipart {kind: photo|header, file}: replace that image. DELETE ?kind=photo|header: remove it.
 */
const kindSchema = z.enum(["photo", "header"]);

export async function GET(request: Request) {
  return creatorRoute(request, "Could not load your profile look", async ({ db, userId }) => ({ brand: await ownBrand(db, userId) }));
}

export async function PUT(request: Request) {
  return creatorRoute(request, "Could not save your accent color", async ({ db, userId }) => {
    const { accent } = z.object({ accent: z.string().max(20).nullable() }).parse(await readBody(request, 1_000));
    return { brand: await setAccent(db, userId, accent) };
  });
}

export async function POST(request: Request) {
  return creatorRoute(request, "Could not upload that image", async ({ db, userId }) => {
    if (Number(request.headers.get("content-length") ?? 0) > PROFILE_IMAGE.header.maxBytes + 64_000) throw new ApplicationError("That image is too large", 413);
    const form = await request.formData();
    const kind: ProfileImageKind = kindSchema.parse(form.get("kind"));
    const file = form.get("file");
    if (!file || typeof file === "string") throw new ApplicationError("Choose an image to upload");
    return { brand: await saveProfileImage(db, await mediaBucket(), userId, kind, new Uint8Array(await file.arrayBuffer())) };
  });
}

export async function DELETE(request: Request) {
  return creatorRoute(request, "Could not remove that image", async ({ db, userId }) => {
    const kind = kindSchema.parse(new URL(request.url).searchParams.get("kind"));
    return { brand: await removeProfileImage(db, await mediaBucket(), userId, kind) };
  });
}
