// A photo made small in the browser before it is sent (lib/people/photo.ts keeps it at 512px): a phone's 6 MB picture goes
// up as a JPEG of a few hundred KB, under the 4.5 MB a request may carry. The browser also reads what the server can't,
// such as an iPhone's HEIC, and turns it the right way up.

const LONGEST = 1024;

async function bitmapOf(file: File): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const i = new Image();
      i.src = url;
      await i.decode();
      return i;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

/** `file` as a JPEG no longer than 1024px on its longest side, or null when the browser can't read it as a picture. */
export async function shrink(file: File): Promise<Blob | null> {
  const picture = await bitmapOf(file).catch(() => null);
  if (!picture) return null;
  const scale = Math.min(1, LONGEST / Math.max(picture.width, picture.height));
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(picture.width * scale), height: Math.round(picture.height * scale) });
  const c = canvas.getContext("2d");
  if (!c) return null;
  c.drawImage(picture, 0, 0, canvas.width, canvas.height);
  if ("close" in picture) picture.close();
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
}

/** Post a change to the signed-in person's own card (app/(platform)/sign-in/me/route.ts). */
export async function saveMe<T>(form: FormData | null, welcomed = false): Promise<{ me: T } | { error: string }> {
  const res = await fetch(welcomed ? "/sign-in/me?welcomed" : "/sign-in/me", { method: "POST", body: form, keepalive: welcomed }).catch(() => null);
  if (!res) return { error: "You're offline. Try again once you're connected." };
  const body = (await res.json().catch(() => null)) as { me: T } | { error: string } | null;
  return body ?? { error: "That didn't save. Try again in a minute." };
}
