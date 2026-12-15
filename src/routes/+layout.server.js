import { handleApiPayload } from '$lib/server/api.js';

export async function load({ locals }) {
  const branding = await handleApiPayload({ action: 'branding' }).catch(() => null);

  return {
    user: locals.user,
    branding: branding?.branding ?? {}
  };
}
