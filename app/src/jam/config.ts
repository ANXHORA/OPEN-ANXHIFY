/**
 * ANXHIFY Jam — the same Supabase data project the Android app uses.
 *
 * There are two projects: ANXHORA ID (identity, app/src/anxhora/config.ts) and
 * the ANXHIFY DATA project below (rooms, room_members, room_queue, jam_* RPCs).
 * An ANXHORA ID token is not accepted by the data project, so the identity
 * token is exchanged at the ANXHORA API bridge for a data-project session
 * (see bridge.ts). The publishable key here is client-safe.
 */
export const JAM_DATA_URL = 'https://yfvojoftfhbeirjvhfit.supabase.co';
export const JAM_DATA_KEY = 'sb_publishable_4PqrfGwZo56z0lTqUYSGrw_9XZ2MTAr';
export const JAM_BRIDGE_URL = 'https://api.anxhora.shop/v1/jam/session';

/** Invite links: https://anxhify.anxhora.shop/<CODE> (and /jam/<CODE> is accepted on open). */
export const JAM_INVITE_BASE = 'https://anxhify.anxhora.shop';

/** Control policy values the schema stores (rooms.guest_controls / jam_set_guest_controls). */
export const JAM_CONTROL_EVERYONE = 'everyone';
export const JAM_CONTROL_OWNER = 'owner';
export type JamControlMode = typeof JAM_CONTROL_EVERYONE | typeof JAM_CONTROL_OWNER;
