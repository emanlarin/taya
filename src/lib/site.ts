/**
 * Site-wide credits. Change them in ONE of two ways:
 *  1. (no code) In Vercel -> Settings -> Environment Variables, set
 *       NEXT_PUBLIC_CREATOR_NAME   e.g. "Juan Dela Cruz"
 *       NEXT_PUBLIC_CREATOR_URL    optional, e.g. "https://facebook.com/yourpage"
 *     then Redeploy.
 *  2. Edit the fallback text below.
 */
export const site = {
  name: "Taya",
  tagline: "Sino ang taya?",
  creatorName: process.env.NEXT_PUBLIC_CREATOR_NAME?.trim() || "Your Name",
  creatorUrl: process.env.NEXT_PUBLIC_CREATOR_URL?.trim() || "",
};
