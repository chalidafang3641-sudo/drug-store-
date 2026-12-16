import { handleApiPayload } from '$lib/server/api.js';

export async function load({ locals }) {
  const branding = locals.branding ?? (await handleApiPayload({ action: 'branding' }).catch(() => null))?.branding ?? {};

  return {
    user: locals.user,
    branding
  };
}
