import { unstable_cache } from "next/cache";
import { adminDb } from "@/lib/firebase-admin";
import { pageMetadata } from "@/lib/metadata";
import ArtistsView from "./ArtistsView";
import { getActiveFestivalYear } from "@/lib/utils";

export const generateMetadata = pageMetadata("artists");

// Public line-up, read on the server and cached for five minutes,
// so admin edits appear on their own without shipping Firebase to visitors.
const loadArtists = unstable_cache(async () => {
  if (!adminDb) return [];
  const snapshot = await adminDb.collection("settings").doc("artists").get();
  const list = snapshot.exists ? snapshot.data().list || [] : [];
  // Plain JSON for the client component; sorted by name.
  return JSON.parse(JSON.stringify(list)).sort((a, b) => (a.name || "").localeCompare(b.name || ""));
}, ["artists"], { revalidate: 300 });

export default async function ArtistsPage() {
  let artists = [];
  try {
    artists = await loadArtists();
  } catch (error) {
    console.error("Artists failed to load:", error);
  }
  return <ArtistsView artists={artists} festivalYear={getActiveFestivalYear()} />;
}
