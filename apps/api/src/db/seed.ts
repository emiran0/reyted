/**
 * Development seed (SPEC §15 step 1).
 *
 * Inserts the TMDB genre list and a handful of films with hand-written
 * metadata so the app is usable before the TMDB sync service exists. No users,
 * no Records — those arrive with auth and the core loop, and seeding them now
 * would mean maintaining aggregate maths in two places.
 */
import path from "node:path";
import { sql } from "drizzle-orm";
import { createDb } from "./client.js";
import { films, genres, filmGenres } from "./schema.js";

/** TMDB's movie genre list (stable ids). */
const GENRES: { id: number; name: string }[] = [
  { id: 28, name: "Action" },
  { id: 12, name: "Adventure" },
  { id: 16, name: "Animation" },
  { id: 35, name: "Comedy" },
  { id: 80, name: "Crime" },
  { id: 99, name: "Documentary" },
  { id: 18, name: "Drama" },
  { id: 10751, name: "Family" },
  { id: 14, name: "Fantasy" },
  { id: 36, name: "History" },
  { id: 27, name: "Horror" },
  { id: 10402, name: "Music" },
  { id: 9648, name: "Mystery" },
  { id: 10749, name: "Romance" },
  { id: 878, name: "Science Fiction" },
  { id: 10770, name: "TV Movie" },
  { id: 53, name: "Thriller" },
  { id: 10752, name: "War" },
  { id: 37, name: "Western" },
];

interface SeedFilm {
  tmdbId: number;
  title: string;
  releaseDate: string;
  runtimeMinutes: number;
  originalLanguage: string;
  tagline: string;
  genreIds: number[];
}

const FILMS: SeedFilm[] = [
  {
    tmdbId: 550,
    title: "Fight Club",
    releaseDate: "1999-10-15",
    runtimeMinutes: 139,
    originalLanguage: "en",
    tagline: "Mischief. Mayhem. Soap.",
    genreIds: [18, 53],
  },
  {
    tmdbId: 27205,
    title: "Inception",
    releaseDate: "2010-07-15",
    runtimeMinutes: 148,
    originalLanguage: "en",
    tagline: "Your mind is the scene of the crime.",
    genreIds: [28, 878, 12],
  },
  {
    tmdbId: 129,
    title: "Spirited Away",
    releaseDate: "2001-07-20",
    runtimeMinutes: 125,
    originalLanguage: "ja",
    tagline: "The tunnel led Chihiro to a mysterious town.",
    genreIds: [16, 10751, 14],
  },
  {
    tmdbId: 496243,
    title: "Parasite",
    releaseDate: "2019-05-30",
    runtimeMinutes: 133,
    originalLanguage: "ko",
    tagline: "Act like you own the place.",
    genreIds: [35, 53, 18],
  },
  {
    tmdbId: 389,
    title: "12 Angry Men",
    releaseDate: "1957-04-10",
    runtimeMinutes: 97,
    originalLanguage: "en",
    tagline: "Life is in their hands. Death is on their minds.",
    genreIds: [18],
  },
  {
    tmdbId: 152601,
    title: "Her",
    releaseDate: "2013-12-18",
    runtimeMinutes: 126,
    originalLanguage: "en",
    tagline: "A Spike Jonze Love Story.",
    genreIds: [18, 10749, 878],
  },
];

/** Slug format from SPEC §6: `{tmdb-id}-{title-year}`. */
export function filmSlug(tmdbId: number, title: string, releaseDate: string | null): string {
  const year = releaseDate ? releaseDate.slice(0, 4) : "";
  const slugged = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return year ? `${tmdbId}-${slugged}-${year}` : `${tmdbId}-${slugged}`;
}

export async function seed(log = console.log): Promise<void> {
  const { db, sql: client } = createDb();
  try {
    await db
      .insert(genres)
      .values(GENRES)
      .onConflictDoUpdate({ target: genres.id, set: { name: sql`excluded.name` } });
    log(`seeded ${GENRES.length} genres`);

    for (const film of FILMS) {
      const [row] = await db
        .insert(films)
        .values({
          tmdbId: film.tmdbId,
          title: film.title,
          slug: filmSlug(film.tmdbId, film.title, film.releaseDate),
          releaseDate: film.releaseDate,
          runtimeMinutes: film.runtimeMinutes,
          originalLanguage: film.originalLanguage,
          tagline: film.tagline,
          syncedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: films.tmdbId,
          set: { title: sql`excluded.title`, syncedAt: sql`excluded.synced_at` },
        })
        .returning({ id: films.id });

      if (!row) continue;
      await db
        .insert(filmGenres)
        .values(film.genreIds.map((genreId) => ({ filmId: row.id, genreId })))
        .onConflictDoNothing();
    }
    log(`seeded ${FILMS.length} films`);
  } finally {
    await client.end({ timeout: 5 });
  }
}

const isMain = process.argv[1] && import.meta.url === `file://${path.resolve(process.argv[1])}`;
if (isMain) {
  seed().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
