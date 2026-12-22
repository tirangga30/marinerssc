'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Trophy, ChevronDown, Calendar } from 'lucide-react';
import {
  NormalizedCompetitionMode,
  StandingsRow,
  UnifiedCompetitionMatch,
  getStageSortOrder,
} from '@/lib/competitionHubUtils';
import { parseWibDate, formatWibTime } from '@/lib/date';

interface SeasonOption {
  season: string;
  href: string;
}

interface CompetitionHubClientProps {
  competitionName: string;
  seasonLabel: string;
  logoUrl: string | null;
  mode: NormalizedCompetitionMode;
  seasonOptions: SeasonOption[];
  matches: UnifiedCompetitionMatch[];
  standings: StandingsRow[];
  ourTeamName: string;
}

type HubTab = 'standings' | 'bracket' | 'results' | 'schedule';

export default function CompetitionHubClient({
  competitionName,
  seasonLabel,
  logoUrl,
  mode,
  seasonOptions,
  matches,
  standings,
  ourTeamName,
}: CompetitionHubClientProps) {
  const router = useRouter();

  const defaultTab: HubTab =
    mode === 'LEAGUE'
      ? 'standings'
      : mode === 'TOURNAMENT'
      ? 'bracket'
      : 'results';

  const [activeTab, setActiveTab] = useState<HubTab>(defaultTab);
  const [activeBracketRound, setActiveBracketRound] = useState<string>('ALL');
  const [seasonMenuOpen, setSeasonMenuOpen] = useState(false);

  // Split results (finished) vs schedule (scheduled / live)
  const finishedMatches = useMemo(
    () =>
      matches
        .filter((m) => m.status === 'finished')
        .sort((a, b) => new Date(b.matchDate).getTime() - new Date(a.matchDate).getTime()),
    [matches]
  );

  const scheduledMatches = useMemo(
    () =>
      matches
        .filter((m) => m.status !== 'finished')
        .sort((a, b) => new Date(a.matchDate).getTime() - new Date(b.matchDate).getTime()),
    [matches]
  );

  // Group matches by stage (e.g. SEMI FINAL, FINAL, MATCH 1, MATCH 2)
  // Khusus FRIENDLY: satukan semua laga di bawah 1 header "MATCHDAY" paling atas
  const groupByStage = (list: UnifiedCompetitionMatch[], descOrder: boolean): Array<[string, UnifiedCompetitionMatch[]]> => {
    if (mode === 'FRIENDLY') {
      return list.length > 0 ? [['MATCHDAY', list]] : [];
    }
    const map = new Map<string, UnifiedCompetitionMatch[]>();
    for (const m of list) {
      const key = m.stage || 'PERTANDINGAN';
      const arr = map.get(key) || [];
      arr.push(m);
      map.set(key, arr);
    }
    const entries = Array.from(map.entries());
    entries.sort(([stageA, listA], [stageB, listB]) => {
      const ordA = getStageSortOrder(stageA, mode);
      const ordB = getStageSortOrder(stageB, mode);
      if (ordA !== ordB) return descOrder ? ordB - ordA : ordA - ordB;
      const tA = listA[0] ? new Date(listA[0].matchDate).getTime() : 0;
      const tB = listB[0] ? new Date(listB[0].matchDate).getTime() : 0;
      return descOrder ? tB - tA : tA - tB;
    });
    return entries;
  };

  const groupedFinished = useMemo(() => groupByStage(finishedMatches, true), [finishedMatches, mode]);
  const groupedScheduled = useMemo(() => groupByStage(scheduledMatches, false), [scheduledMatches, mode]);

  // Bracket rounds (sorted progression: 32 Besar -> 16 Besar -> Perempat Final -> Semi Final -> Juara 3 -> Final)
  const bracketRounds = useMemo(() => {
    const map = new Map<string, UnifiedCompetitionMatch[]>();
    for (const m of matches) {
      const key = m.stage || 'PERTANDINGAN';
      const arr = map.get(key) || [];
      arr.push(m);
      map.set(key, arr);
    }
    return Array.from(map.entries()).sort(
      ([a], [b]) => getStageSortOrder(a, 'TOURNAMENT') - getStageSortOrder(b, 'TOURNAMENT')
    );
  }, [matches]);

  const ourTeamLower = (ourTeamName || '').trim().toLowerCase();

  const renderCompactMatchList = (
    groups: Array<[string, UnifiedCompetitionMatch[]]>,
    emptyMessage: string
  ) => {
    if (groups.length === 0) {
      return (
        <div className="py-12 px-4 text-center space-y-2">
          <Calendar className="w-8 h-8 mx-auto text-slate-300" />
          <p className="text-xs sm:text-sm font-semibold text-slate-500">{emptyMessage}</p>
        </div>
      );
    }

    return (
      <div className="-mx-3 sm:-mx-6 lg:mx-0 rounded-none lg:rounded-2xl overflow-hidden shadow-none border-x-0 border-t-0 border-b lg:border border-slate-200 bg-transparent">
        <div>
          {groups.map(([stageTitle, stageMatches], groupIdx) => (
            <React.Fragment key={stageTitle}>
              {/* Stage Group Header: e.g. SEMI FINAL / FINAL / MATCH 1 */}
              <div
                className={`px-3 sm:px-4 py-2 flex items-center justify-between text-[11px] font-black uppercase tracking-wider bg-slate-50 border-b border-slate-200 text-slate-900 ${
                  groupIdx === 0 ? '' : 'border-t border-slate-200'
                }`}
              >
                <span>{stageTitle}</span>
                <span className="text-[10px] font-bold text-slate-400">
                  {stageMatches.length} Laga
                </span>
              </div>

              {/* Rows in this stage */}
              <div className="divide-y divide-slate-100">
                {stageMatches.map((m) => {
                  const matchD = parseWibDate(m.matchDate);
                  const dateStr = !isNaN(matchD.getTime())
                    ? matchD.toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit' }).replace('/', '.')
                    : '—';
                  const timeStr = !isNaN(matchD.getTime())
                    ? formatWibTime(m.matchDate).replace(/\s*WIB$/i, '').trim()
                    : '';

                  const isHomeOurs =
                    (m.isOurMatch && m.isHomeOurTeam === true) ||
                    (ourTeamLower && m.homeTeamName.trim().toLowerCase() === ourTeamLower);
                  const isAwayOurs =
                    (m.isOurMatch && m.isHomeOurTeam === false) ||
                    (ourTeamLower && m.awayTeamName.trim().toLowerCase() === ourTeamLower);

                  const hasScore =
                    m.status === 'finished' &&
                    m.homeScore !== null &&
                    m.awayScore !== null;

                  // Result badge ONLY for our team matches that are finished
                  let ourResultBadge: { label: 'M' | 'S' | 'K'; bg: string } | null = null;
                  if (m.isOurMatch && hasScore) {
                    const our = isHomeOurs ? Number(m.homeScore) : Number(m.awayScore);
                    const opp = isHomeOurs ? Number(m.awayScore) : Number(m.homeScore);
                    if (our > opp) ourResultBadge = { label: 'M', bg: '#16a34a' };
                    else if (our < opp) ourResultBadge = { label: 'K', bg: '#dc2626' };
                    else ourResultBadge = { label: 'S', bg: '#d97706' };
                  }

                  const rowInner = (
                    <>
                      {/* Tanggal */}
                      <span className="text-[11px] sm:text-xs font-bold font-mono text-slate-600">
                        {dateStr}
                      </span>

                      {/* Teams (Top = Home, Bottom = Away) */}
                      <div className="flex flex-col gap-0.5 min-w-0 pr-1 sm:pr-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <img
                            src={m.homeTeamLogo || '/defaultteam.webp'}
                            alt={m.homeTeamName}
                            className="w-4 h-4 object-contain shrink-0"
                          />
                          <span
                            className={`text-xs uppercase tracking-wide truncate flex-1 ${
                              isHomeOurs ? 'font-bold text-blue-600' : 'font-semibold text-slate-800'
                            }`}
                          >
                            {m.homeTeamName.toUpperCase()}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 min-w-0">
                          <img
                            src={m.awayTeamLogo || '/defaultteam.webp'}
                            alt={m.awayTeamName}
                            className="w-4 h-4 object-contain shrink-0"
                          />
                          <span
                            className={`text-xs uppercase tracking-wide truncate flex-1 ${
                              isAwayOurs ? 'font-bold text-blue-600' : 'font-semibold text-slate-800'
                            }`}
                          >
                            {m.awayTeamName.toUpperCase()}
                          </span>
                        </div>
                      </div>

                      {/* Score / Status (Jam di sebelah kiri kotak ?) */}
                      <div className="flex items-center justify-end gap-2 sm:gap-2.5 shrink-0 pl-1">
                        {hasScore ? (
                          <div className="flex flex-col text-right justify-center gap-0.5 font-mono font-black text-xs sm:text-sm leading-tight">
                            <span className={isHomeOurs ? 'text-blue-600' : 'text-slate-900'}>
                              {m.homeScore}
                            </span>
                            <span className={isAwayOurs ? 'text-blue-600' : 'text-slate-900'}>
                              {m.awayScore}
                            </span>
                          </div>
                        ) : m.status === 'live' ? (
                          <span className="px-1.5 py-0.5 rounded bg-red-500 text-white text-[9px] font-black uppercase animate-pulse">
                            LIVE
                          </span>
                        ) : (
                          <>
                            {timeStr && (
                              <span className="text-[11px] sm:text-xs font-bold font-mono text-slate-500">
                                {timeStr}
                              </span>
                            )}
                            <span
                              className="w-5 h-5 rounded flex items-center justify-center text-[10px] font-black text-white shrink-0 shadow-2xs"
                              style={{ background: '#94a3b8' }}
                              title="Belum Dimainkan"
                            >
                              ?
                            </span>
                          </>
                        )}

                        {ourResultBadge && (
                          <span
                            className="w-5 h-5 rounded flex items-center justify-center text-[10px] font-black text-white shrink-0 shadow-2xs"
                            style={{ background: ourResultBadge.bg }}
                          >
                            {ourResultBadge.label}
                          </span>
                        )}
                      </div>
                    </>
                  );

                  // ONLY our team's match is clickable!
                  if (m.isOurMatch && m.ourMatchId) {
                    return (
                      <Link
                        key={m.id}
                        href={`/matches/${m.ourMatchId}`}
                        className="grid px-3 sm:px-4 py-2.5 sm:py-3 bg-transparent hover:bg-slate-50/40 transition-colors items-center cursor-pointer gap-2 sm:gap-3"
                        style={{ gridTemplateColumns: '64px 1fr auto' }}
                      >
                        {rowInner}
                      </Link>
                    );
                  }

                  return (
                    <div
                      key={m.id}
                      className="grid px-3 sm:px-4 py-2.5 sm:py-3 bg-transparent items-center gap-2 sm:gap-3 select-none"
                      style={{ gridTemplateColumns: '64px 1fr auto' }}
                    >
                      {rowInner}
                    </div>
                  );
                })}
              </div>
            </React.Fragment>
          ))}
        </div>
      </div>
    );
  };

  const renderBracketCard = (m: UnifiedCompetitionMatch) => {
    const hasScore = m.status === 'finished' && m.homeScore !== null && m.awayScore !== null;
    const homeWon = hasScore && Number(m.homeScore) > Number(m.awayScore);
    const awayWon = hasScore && Number(m.awayScore) > Number(m.homeScore);
    const isHomeOurs =
      (m.isOurMatch && m.isHomeOurTeam === true) ||
      (ourTeamLower && m.homeTeamName.trim().toLowerCase() === ourTeamLower);
    const isAwayOurs =
      (m.isOurMatch && m.isHomeOurTeam === false) ||
      (ourTeamLower && m.awayTeamName.trim().toLowerCase() === ourTeamLower);
    const matchD = parseWibDate(m.matchDate);
    const dateLabel = !isNaN(matchD.getTime())
      ? matchD.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })
      : '';

    const cardBody = (
      <div
        className={`rounded-xl border overflow-hidden transition-colors ${
          m.isOurMatch
            ? 'border-blue-400/70 hover:border-blue-500 bg-white'
            : 'border-slate-200 bg-white'
        }`}
      >
        <div className="px-3 py-1 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-[9px] font-bold uppercase text-slate-500">
          <span>{dateLabel || m.stage}</span>
          {m.status === 'live' ? (
            <span className="text-red-600 font-black">LIVE</span>
          ) : hasScore ? (
            <span className="text-emerald-600 font-black">FT</span>
          ) : (
            <span>JADWAL</span>
          )}
        </div>
        <div className="divide-y divide-slate-100">
          <div
            className={`px-3 py-2 flex items-center justify-between gap-2 text-xs ${
              homeWon ? 'font-black' : 'font-semibold'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <img
                src={m.homeTeamLogo || '/defaultteam.webp'}
                alt={m.homeTeamName}
                className="w-4 h-4 object-contain shrink-0"
              />
              <span
                className={`uppercase truncate ${
                  isHomeOurs ? 'text-blue-600 font-black' : 'text-slate-900'
                }`}
              >
                {m.homeTeamName}
              </span>
            </div>
            <span
              className={`font-mono text-xs shrink-0 ${
                homeWon ? 'font-black text-blue-600' : 'font-bold text-slate-500'
              }`}
            >
              {hasScore ? m.homeScore : '-'}
            </span>
          </div>

          <div
            className={`px-3 py-2 flex items-center justify-between gap-2 text-xs ${
              awayWon ? 'font-black' : 'font-semibold'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <img
                src={m.awayTeamLogo || '/defaultteam.webp'}
                alt={m.awayTeamName}
                className="w-4 h-4 object-contain shrink-0"
              />
              <span
                className={`uppercase truncate ${
                  isAwayOurs ? 'text-blue-600 font-black' : 'text-slate-900'
                }`}
              >
                {m.awayTeamName}
              </span>
            </div>
            <span
              className={`font-mono text-xs shrink-0 ${
                awayWon ? 'font-black text-blue-600' : 'font-bold text-slate-500'
              }`}
            >
              {hasScore ? m.awayScore : '-'}
            </span>
          </div>
        </div>
      </div>
    );

    if (m.isOurMatch && m.ourMatchId) {
      return (
        <Link key={m.id} href={`/matches/${m.ourMatchId}`} className="block cursor-pointer">
          {cardBody}
        </Link>
      );
    }

    return <div key={m.id}>{cardBody}</div>;
  };

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-0">
      {/* ═══════════════════ COMPETITION HEADER (Logo kiri, Nama kanan, Tahun di bawah nama) ═══════════════════ */}
      <div className="flex items-center gap-3.5 sm:gap-4 text-left pt-1 pb-4 sm:pb-5">
        {/* Competition Logo (Left) */}
        <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-slate-100/80 border border-slate-200 flex items-center justify-center p-1.5 overflow-hidden shadow-2xs shrink-0">
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={competitionName}
              className="w-full h-full object-contain"
            />
          ) : (
            <Trophy className="w-7 h-7 sm:w-8 sm:h-8 text-blue-600" strokeWidth={2} />
          )}
        </div>

        {/* Competition Name & Year Selector (Right of logo, Year directly below Name) */}
        <div className="min-w-0 flex-1 space-y-1">
          <h1 className="text-base sm:text-2xl font-black uppercase tracking-wide text-slate-900 leading-tight truncate">
            {competitionName}
          </h1>

          {/* Year / Season Selector (tanpa box, ukuran sama persis, simbol v di kanan bila ada pilihan) */}
          <div className="flex items-center">
            {seasonOptions.length > 1 ? (
              <div className="relative inline-flex items-center">
                <button
                  type="button"
                  aria-label="Pilih Tahun Kompetisi"
                  aria-expanded={seasonMenuOpen}
                  onClick={() => setSeasonMenuOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1 p-0 m-0 bg-transparent border-0 text-xs font-black font-mono text-slate-500 hover:text-blue-600 cursor-pointer focus:outline-none transition-colors"
                >
                  <span>{seasonLabel}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-slate-500 transition-transform ${
                      seasonMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {seasonMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-30"
                      onClick={() => setSeasonMenuOpen(false)}
                    />
                    <div className="absolute left-0 top-full mt-1.5 z-40 min-w-[100px] rounded-xl bg-white border border-slate-200 shadow-lg py-1 overflow-hidden">
                      {seasonOptions.map((opt) => {
                        const isSelected = opt.season === seasonLabel;
                        return (
                          <button
                            key={opt.season}
                            type="button"
                            onClick={() => {
                              setSeasonMenuOpen(false);
                              if (!isSelected) router.push(opt.href);
                            }}
                            className={`w-full text-left px-3 py-1.5 text-xs font-mono font-black transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-blue-50 text-blue-600'
                                : 'text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {opt.season}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            ) : (
              <span className="text-xs font-black font-mono text-slate-500">
                {seasonLabel}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* ═══════════════════ NAVIGATION BAR (Match Detail Style) ═══════════════════ */}
      <div className="-mx-3 sm:-mx-6 lg:mx-0 px-3 sm:px-6 lg:px-0 flex items-center gap-6 sm:gap-8 border-b border-slate-200 overflow-x-auto no-scrollbar">
        {mode === 'LEAGUE' && (
          <button
            type="button"
            onClick={() => setActiveTab('standings')}
            className={`pb-2.5 sm:pb-3 text-xs sm:text-sm font-bold uppercase tracking-wider transition-all duration-200 border-b-2 shrink-0 cursor-pointer ${
              activeTab === 'standings'
                ? 'border-blue-600 text-blue-600 font-black'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            Klasemen
          </button>
        )}

        {mode === 'TOURNAMENT' && (
          <button
            type="button"
            onClick={() => setActiveTab('bracket')}
            className={`pb-2.5 sm:pb-3 text-xs sm:text-sm font-bold uppercase tracking-wider transition-all duration-200 border-b-2 shrink-0 cursor-pointer ${
              activeTab === 'bracket'
                ? 'border-blue-600 text-blue-600 font-black'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            Bagan
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveTab('results')}
          className={`pb-2.5 sm:pb-3 text-xs sm:text-sm font-bold uppercase tracking-wider transition-all duration-200 border-b-2 shrink-0 cursor-pointer ${
            activeTab === 'results'
              ? 'border-blue-600 text-blue-600 font-black'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          Hasil Pertandingan
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('schedule')}
          className={`pb-2.5 sm:pb-3 text-xs sm:text-sm font-bold uppercase tracking-wider transition-all duration-200 border-b-2 shrink-0 cursor-pointer ${
            activeTab === 'schedule'
              ? 'border-blue-600 text-blue-600 font-black'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          Jadwal Pertandingan
        </button>
      </div>

      {/* ═══════════════════ TAB: KLASEMEN (FIFA STANDARD) ═══════════════════ */}
      {mode === 'LEAGUE' && activeTab === 'standings' && (
        <div className="lg:pt-4 animate-fadeIn">
          <div className="-mx-3 sm:-mx-6 lg:mx-0 rounded-none lg:rounded-2xl overflow-hidden border-x-0 border-t-0 border-b lg:border border-slate-200 bg-transparent">
            {standings.length === 0 ? (
              <div className="py-12 px-4 text-center text-xs sm:text-sm text-slate-500 font-semibold">
                Belum ada data klasemen untuk liga ini.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="py-2.5 pl-3 pr-1.5 w-8 text-center">#</th>
                      <th className="py-2.5 px-2">Tim</th>
                      <th className="py-2.5 px-1.5 text-center w-8" title="Main">M</th>
                      <th className="py-2.5 px-1.5 text-center w-8" title="Menang">M</th>
                      <th className="py-2.5 px-1.5 text-center w-8" title="Seri">S</th>
                      <th className="py-2.5 px-1.5 text-center w-8" title="Kalah">K</th>
                      <th className="py-2.5 px-1.5 text-center w-10" title="Goal Agregat (Selisih Gol)">GA</th>
                      <th className="py-2.5 pl-1.5 pr-3 text-center w-10" title="Poin">P</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {standings.map((row) => (
                      <tr
                        key={row.teamKey}
                        className={row.isOurClub ? 'bg-blue-500/10' : 'bg-transparent'}
                      >
                        <td className="py-2.5 pl-3 pr-1.5 text-center font-mono font-black text-[11px] sm:text-xs text-slate-700">
                          {row.rank}
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <img
                              src={row.logoUrl || '/defaultteam.webp'}
                              alt={row.teamName}
                              className="w-5 h-5 object-contain shrink-0"
                            />
                            <span
                              className={`text-xs uppercase tracking-wide truncate ${
                                row.isOurClub
                                  ? 'font-black text-blue-600'
                                  : 'font-bold text-slate-900'
                              }`}
                            >
                              {row.teamName}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-1.5 text-center font-mono font-semibold text-slate-700">
                          {row.played}
                        </td>
                        <td className="py-2.5 px-1.5 text-center font-mono text-slate-700">
                          {row.won}
                        </td>
                        <td className="py-2.5 px-1.5 text-center font-mono text-slate-700">
                          {row.drawn}
                        </td>
                        <td className="py-2.5 px-1.5 text-center font-mono text-slate-700">
                          {row.lost}
                        </td>
                        <td className="py-2.5 px-1.5 text-center font-mono font-semibold text-slate-700">
                          {row.goalDiff > 0 ? `+${row.goalDiff}` : row.goalDiff}
                        </td>
                        <td className="py-2.5 pl-1.5 pr-3 text-center font-mono font-black text-slate-900">
                          {row.points}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ═══════════════════ TAB: BAGAN (TOURNAMENT BRACKET) ═══════════════════ */}
      {mode === 'TOURNAMENT' && activeTab === 'bracket' && (
        <div className="animate-fadeIn">
          {/* Sub-Navigation per Babak (tepat di bawah navigasi Bagan) */}
          {bracketRounds.length > 0 && (
            <div className="-mx-3 sm:-mx-6 lg:mx-0 px-3 sm:px-6 lg:px-0 flex items-center gap-4 sm:gap-6 border-b border-slate-200 overflow-x-auto no-scrollbar bg-slate-50/60">
              <button
                type="button"
                onClick={() => setActiveBracketRound('ALL')}
                className={`py-2.5 text-[11px] sm:text-xs font-bold uppercase tracking-wider border-b-2 transition-colors shrink-0 cursor-pointer ${
                  activeBracketRound === 'ALL'
                    ? 'border-blue-600 text-blue-600 font-black'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                Semua Babak
              </button>
              {bracketRounds.map(([roundName]) => (
                <button
                  key={roundName}
                  type="button"
                  onClick={() => setActiveBracketRound(roundName)}
                  className={`py-2.5 text-[11px] sm:text-xs font-bold uppercase tracking-wider border-b-2 transition-colors shrink-0 cursor-pointer ${
                    activeBracketRound === roundName
                      ? 'border-blue-600 text-blue-600 font-black'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {roundName}
                </button>
              ))}
            </div>
          )}

          {bracketRounds.length === 0 ? (
            <div className="py-12 px-4 text-center text-xs sm:text-sm text-slate-500 font-semibold">
              Belum ada bagan pertandingan untuk turnamen ini.
            </div>
          ) : activeBracketRound === 'ALL' ? (
            /* Full Bracket Tree View (32 Besar -> 16 Besar -> Perempat Final -> Semi Final -> Final) */
            <div className="pt-4 overflow-x-auto pb-4">
              <div className="flex items-stretch gap-5 sm:gap-7 min-w-max">
                {bracketRounds.map(([roundName, roundMatches], roundIdx) => (
                  <div
                    key={roundName}
                    className="w-[240px] sm:w-[260px] flex flex-col shrink-0"
                  >
                    <div className="mb-3 px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-center text-[11px] font-black uppercase tracking-wider text-slate-800">
                      {roundName}
                    </div>
                    <div className="flex-1 flex flex-col justify-around gap-3 relative">
                      {roundMatches.map((m) => (
                        <div key={m.id} className="relative">
                          {renderBracketCard(m)}
                          {roundIdx < bracketRounds.length - 1 && (
                            <span
                              aria-hidden="true"
                              className="hidden sm:block absolute top-1/2 -right-5 w-5 h-px bg-slate-300"
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            /* Focused Single Round View */
            <div className="pt-4 space-y-3 max-w-2xl">
              {bracketRounds
                .filter(([roundName]) => roundName === activeBracketRound)
                .map(([roundName, roundMatches]) => (
                  <div key={roundName} className="space-y-3">
                    <h2 className="text-xs font-black uppercase tracking-wider text-slate-700">
                      {roundName} ({roundMatches.length} Laga)
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {roundMatches.map((m) => renderBracketCard(m))}
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* ═══════════════════ TAB: HASIL PERTANDINGAN ═══════════════════ */}
      {activeTab === 'results' && (
        <div className="lg:pt-4 animate-fadeIn">
          {renderCompactMatchList(
            groupedFinished,
            'Belum ada hasil pertandingan di kompetisi ini.'
          )}
        </div>
      )}

      {/* ═══════════════════ TAB: JADWAL PERTANDINGAN ═══════════════════ */}
      {activeTab === 'schedule' && (
        <div className="lg:pt-4 animate-fadeIn">
          {renderCompactMatchList(
            groupedScheduled,
            'Belum ada jadwal pertandingan mendatang di kompetisi ini.'
          )}
        </div>
      )}
    </div>
  );
}
