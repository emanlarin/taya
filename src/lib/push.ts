"use client";

/** Browser side of web push for this one device. */
import { removePushSubscription, savePushSubscription } from "@/app/actions";

export const VAPID_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

export type PushState = "unconfigured" | "install" | "unsupported" | "blocked" | "off" | "on";

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** iPhone and iPad only allow push for apps added to the Home Screen. */
const needsInstall = () => {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  return ios && !standalone;
};

function keyBytes(base64: string) {
  const b = atob(base64.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

const current = async () => (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription() ?? null;

export async function pushState(): Promise<PushState> {
  if (!VAPID_KEY) return "unconfigured";
  if (needsInstall()) return "install";
  if (!supported()) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  return Notification.permission === "granted" && (await current()) ? "on" : "off";
}

async function register(sub: PushSubscription) {
  const j = sub.toJSON();
  return savePushSubscription({ endpoint: sub.endpoint, p256dh: j.keys?.p256dh ?? "", auth: j.keys?.auth ?? "" });
}

/** Must be called from a tap: browsers only show the permission prompt then. */
export async function enablePush(): Promise<{ state: PushState; error?: string }> {
  if ((await Notification.requestPermission()) !== "granted") {
    return { state: Notification.permission === "denied" ? "blocked" : "off" };
  }
  await navigator.serviceWorker.register("/sw.js");
  const reg = await navigator.serviceWorker.ready;
  const options = { userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_KEY) };
  let sub: PushSubscription;
  try {
    sub = await reg.pushManager.subscribe(options);
  } catch {
    // an old subscription made with a different key blocks a new one
    await (await reg.pushManager.getSubscription())?.unsubscribe();
    sub = await reg.pushManager.subscribe(options);
  }
  const res = await register(sub);
  if (res.error) {
    await sub.unsubscribe();
    return { state: "off", error: res.error };
  }
  return { state: "on" };
}

export async function disablePush() {
  if (!supported()) return;
  const sub = await current();
  if (!sub) return;
  await removePushSubscription(sub.endpoint).catch(() => {});
  await sub.unsubscribe();
}

/** Keeps the saved subscription current, and tied to whoever is signed in now. */
export async function syncPush() {
  if (!VAPID_KEY || !supported() || Notification.permission !== "granted") return;
  const sub = await current();
  if (sub) await register(sub);
}

/** A sample drawn by this device, so people can see what Taya's notifications look like. */
export async function previewPush() {
  const reg = await navigator.serviceWorker.ready;
  await reg.showNotification("May bagong ambagan sa Barkada Trip!", {
    body: "Halimbawa lang: Ana added “Dinner” (₱1,200.00). Share mo: ₱300.00.",
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    tag: "taya-preview",
    data: { url: "/notifications" },
  });
}
