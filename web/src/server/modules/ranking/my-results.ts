import "server-only";
import { db } from "@/server/db";
import { MEDAL_INFO, resolveMedal, type MedalCategory } from "@/lib/medal";

/**
 * Hasil milik peserta per event-mapel (halaman /hasil).
 * Hanya ranking run berstatus PUBLISHED yang dibaca. Tidak pernah mengembalikan
 * total poin, durasi, atau rincian per tingkat; hanya peringkat & predikat.
 */

const TOP_LIMIT = 10;

export type MyResultBoardRow = {
  rank: number;
  isTied: boolean;
  name: string;
  school: string;
  medal: MedalCategory;
  predikat: string;
  isMe: boolean;
};

export type MyPublishedResult = {
  publishedAt: Date | null;
  participantCount: number;
  me: { rank: number; isTied: boolean; medal: MedalCategory; medalLabel: string; predikat: string } | null;
  board: MyResultBoardRow[];
  /** Baris milik peserta bila berada di luar daftar teratas. */
  meOutsideTop: MyResultBoardRow | null;
};

export type MySubjectResult = {
  competitionSubjectId: string;
  subject: string;
  level: string;
  levelCode: string;
  sessionStatus: "IN_PROGRESS" | "SUBMITTED" | "SCORED" | "VOID" | null;
  published: MyPublishedResult | null;
};

export type MyEventResults = {
  competitionId: string;
  event: string;
  resultAnnounceAt: Date | null;
  subjects: MySubjectResult[];
};

const boardSelect = {
  id: true,
  rank: true,
  isTied: true,
  awardCategory: true,
  userId: true,
  examSession: { select: { registrationSubject: { select: { registration: { select: { fullNameSnapshot: true, schoolNameSnapshot: true } } } } } },
} as const;

export async function listMyResults(userId: string): Promise<MyEventResults[]> {
  const registrations = await db.registration.findMany({
    where: { userId, status: "ACTIVE" },
    orderBy: { createdAt: "desc" },
    select: {
      competition: { select: { id: true, name: true, resultAnnounceAt: true } },
      subjects: {
        orderBy: { createdAt: "asc" },
        select: {
          competitionSubject: {
            select: {
              id: true,
              subject: { select: { name: true, sortOrder: true, educationLevel: { select: { name: true, code: true } } } },
            },
          },
          examSession: { select: { status: true } },
        },
      },
    },
  });

  const csIds = registrations.flatMap((r) => r.subjects.map((s) => s.competitionSubject.id));
  const runs = csIds.length
    ? await db.rankingRun.findMany({
        where: { competitionSubjectId: { in: csIds }, status: "PUBLISHED" },
        select: { id: true, competitionSubjectId: true, participantCount: true, publishedAt: true },
      })
    : [];

  const published = new Map<string, MyPublishedResult>();
  await Promise.all(
    runs.map(async (run) => {
      const [top, mine] = await Promise.all([
        db.rankingResult.findMany({
          where: { rankingRunId: run.id },
          // Urutan rank lalu id: id insert mengikuti urutan final.
          orderBy: [{ rank: "asc" }, { id: "asc" }],
          take: TOP_LIMIT,
          select: boardSelect,
        }),
        db.rankingResult.findFirst({ where: { rankingRunId: run.id, userId }, select: boardSelect }),
      ]);
      const toRow = (r: (typeof top)[number]): MyResultBoardRow => {
        const medal = resolveMedal(r.awardCategory, r.rank, run.participantCount) ?? "PESERTA_AKTIF";
        const reg = r.examSession.registrationSubject.registration;
        return {
          rank: r.rank,
          isTied: r.isTied,
          name: reg.fullNameSnapshot,
          school: reg.schoolNameSnapshot,
          medal,
          predikat: MEDAL_INFO[medal].predikat,
          isMe: r.userId === userId,
        };
      };
      const myMedal = mine ? resolveMedal(mine.awardCategory, mine.rank, run.participantCount) : null;
      published.set(run.competitionSubjectId, {
        publishedAt: run.publishedAt,
        participantCount: run.participantCount,
        me:
          mine && myMedal
            ? { rank: mine.rank, isTied: mine.isTied, medal: myMedal, medalLabel: MEDAL_INFO[myMedal].label, predikat: MEDAL_INFO[myMedal].predikat }
            : null,
        board: top.map(toRow),
        meOutsideTop: mine && !top.some((t) => t.id === mine.id) ? toRow(mine) : null,
      });
    }),
  );

  return registrations.map((r) => ({
    competitionId: r.competition.id,
    event: r.competition.name,
    resultAnnounceAt: r.competition.resultAnnounceAt,
    subjects: r.subjects
      .slice()
      .sort((a, b) => a.competitionSubject.subject.sortOrder - b.competitionSubject.subject.sortOrder)
      .map((s) => ({
        competitionSubjectId: s.competitionSubject.id,
        subject: s.competitionSubject.subject.name,
        level: s.competitionSubject.subject.educationLevel.name,
        levelCode: s.competitionSubject.subject.educationLevel.code,
        sessionStatus: s.examSession?.status ?? null,
        published: published.get(s.competitionSubject.id) ?? null,
      })),
  }));
}
