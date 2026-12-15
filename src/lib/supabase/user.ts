import { cache } from "react";
import { createClient } from "./server";

/**
 * The signed-in user, verified with Supabase Auth. Wrapped in React's cache() so the layout,
 * the page and generateMetadata share ONE network call per request instead of one each.
 */
export const getAuthUser = cache(async () => {
  const {
    data: { user },
  } = await createClient().auth.getUser();
  return user;
});
