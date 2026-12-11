// TEMPORARY - remove in Phase B of the ambassador -> promoter rename.
//
// The role, the display-name field, the registration fields on tickets/occupants and the rates were
// all called "ambassador" in stored data. New code writes the "promoter" names only. Until
// scripts/migrate-promoter-rename.mjs has rewritten every old document, reads accept both, so
// nobody loses access and no pass loses its registrant in the window between deploy and migration.
//
// Phase B (after the migration reports 0 legacy documents left): delete this file, inline the
// `promoter*` reads, and drop the 'ambassador' entries from firestore.rules and the role lists.
export const LEGACY_PROMOTER_ROLE = "ambassador";

/** Roles that may use the promoter dashboard (superadmin is added by each caller). */
export const PROMOTER_ROLES = ["promoter", LEGACY_PROMOTER_ROLE];

export const isPromoterRole = role => PROMOTER_ROLES.includes(role);

export const promoterIdOf = ticket => ticket?.promoterId ?? ticket?.ambassadorId ?? null;
export const promoterNameOf = ticket => ticket?.promoterName ?? ticket?.ambassadorName ?? "";
export const promoterRateOf = source => source?.promoterRate ?? source?.ambassadorRate;
export const promoterDisplayNameOf = profile => profile?.promoterDisplayName ?? profile?.ambassadorDisplayName ?? "";
