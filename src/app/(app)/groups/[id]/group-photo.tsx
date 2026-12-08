"use client";

import { useRef, useTransition } from "react";
import { removeGroupPhoto, setGroupPhoto } from "@/app/actions";
import { useUi } from "@/components/feedback";
import { GroupAvatar } from "@/components/ui";

/** Centre-crops to a 512px square, so large phone photos upload quickly. */
async function toSquare(file: File): Promise<Blob> {
  const img = await createImageBitmap(file);
  const side = Math.min(img.width, img.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.min(512, side);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff"; // JPEG has no transparency
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
  return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("encode"))), "image/jpeg", 0.85));
}

export function GroupPhoto({ groupId, name, photoUrl, canEdit }: { groupId: string; name: string; photoUrl?: string | null; canEdit: boolean }) {
  const ui = useUi();
  const input = useRef<HTMLInputElement>(null);
  const [busy, start] = useTransition();
  const avatar = <GroupAvatar name={name} photoUrl={photoUrl} size={72} className="ring-2 ring-ivory/30" />;
  if (!canEdit) return avatar;

  function pick(file: File) {
    start(async () => {
      try {
        const form = new FormData();
        form.set("photo", await toSquare(file), "photo.jpg");
        const r = await setGroupPhoto(groupId, form);
        r.error ? ui.toast(r.error, "error") : ui.toast("Group photo updated.");
      } catch {
        ui.toast("Couldn't read that image. Try a JPG or PNG.", "error");
      }
    });
  }

  return (
    <div className="flex items-center gap-2">
      <button type="button" disabled={busy} onClick={() => input.current?.click()} aria-label={photoUrl ? "Change group photo" : "Add group photo"}
        className="relative rounded-2xl transition active:scale-95 disabled:opacity-60">
        {avatar}
        <span aria-hidden className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full bg-gold text-charcoal shadow-card">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 8h3l2-3h6l2 3h3v11H4Z" /><circle cx="12" cy="13" r="3.5" />
          </svg>
        </span>
      </button>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) pick(f); }} />
      {busy && <span role="status" className="text-xs font-semibold text-ivory/80">Saving…</span>}
      {!busy && photoUrl && (
        <button type="button" className="min-h-[44px] rounded-full px-3 text-xs font-bold text-ivory/80 hover:bg-ivory/10"
          onClick={async () => {
            if (!(await ui.confirm({ title: "Remove group photo?", body: "The group's initials will show instead.", confirmLabel: "Remove", danger: true }))) return;
            start(async () => {
              const r = await removeGroupPhoto(groupId);
              r.error ? ui.toast(r.error, "error") : ui.toast("Photo removed.", "info");
            });
          }}>
          Remove
        </button>
      )}
    </div>
  );
}
