'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Users,
  Activity,
  BookOpenCheck,
  MessageSquare,
  Mail,
  Search,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  Star,
  Clock,
  RefreshCw,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type {
  ReaderManagementResponse,
  ReaderManagementTab,
} from '@/types/reader-management';

interface ReaderManagementViewProps {
  token: string;
}

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return '—';
  }
}

function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return '0s';
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  if (mins < 60) return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
  const hours = Math.floor(mins / 60);
  return `${hours}h ${mins % 60}m`;
}

export function ReaderManagementView({ token }: ReaderManagementViewProps) {
  const [tab, setTab] = useState<ReaderManagementTab>('readers');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [provider, setProvider] = useState('all');
  const [subscriptionStatus, setSubscriptionStatus] = useState('all');
  const [magazineId, setMagazineId] = useState('all');
  const [rating, setRating] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  const [data, setData] = useState<ReaderManagementResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const params = new URLSearchParams({
        tab,
        page: String(page),
        pageSize: '20',
      });
      if (debouncedSearch) params.set('search', debouncedSearch);
      if (provider !== 'all') params.set('provider', provider);
      if (subscriptionStatus !== 'all') params.set('subscriptionStatus', subscriptionStatus);
      if (magazineId !== 'all') params.set('magazineId', magazineId);
      if (rating !== 'all') params.set('rating', rating);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);

      const res = await fetch(`/api/admin/readers?${params.toString()}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || 'Failed to load reader management data.');
      }

      setData(json as ReaderManagementResponse);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to load reader analytics.');
    } finally {
      setIsLoading(false);
    }
  }, [tab, page, debouncedSearch, provider, subscriptionStatus, magazineId, rating, dateFrom, dateTo, token]);

  useEffect(() => {
    if (token) {
      fetchData();
    }
  }, [token, fetchData]);

  const handleTabChange = (nextTab: ReaderManagementTab) => {
    setTab(nextTab);
    setPage(1);
  };

  const resetFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setProvider('all');
    setSubscriptionStatus('all');
    setMagazineId('all');
    setRating('all');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  const stats = data?.stats;
  const pagination = data?.pagination;

  const kpiCards = [
    {
      label: 'Registered Readers',
      value: stats?.totalRegisteredReaders ?? '—',
      icon: Users,
    },
    {
      label: 'Active (7 Days)',
      value: stats?.activeReaders7d ?? '—',
      icon: Activity,
    },
    {
      label: 'Active (30 Days)',
      value: stats?.activeReaders30d ?? '—',
      icon: Clock,
    },
    {
      label: 'Reading Sessions',
      value: stats?.totalReadingSessions ?? '—',
      icon: BookOpenCheck,
    },
    {
      label: 'Magazine Reads',
      value: stats?.totalMagazineReads ?? '—',
      icon: BookOpenCheck,
    },
    {
      label: 'Feedback Responses',
      value: stats?.totalFeedbackResponses ?? '—',
      sub:
        stats?.averageRating !== null && stats?.averageRating !== undefined
          ? `Avg ${stats.averageRating} / 5`
          : undefined,
      icon: MessageSquare,
    },
    {
      label: 'Email Subscribers',
      value: stats?.totalEmailSubscribers ?? '—',
      sub:
        stats && stats.totalUnsubscribed > 0
          ? `${stats.totalUnsubscribed} unsubscribed`
          : undefined,
      icon: Mail,
    },
  ];

  const tabs: { id: ReaderManagementTab; label: string }[] = [
    { id: 'readers', label: 'Registered Readers' },
    { id: 'activity', label: 'Reading Activity' },
    { id: 'feedback', label: 'Feedback' },
    { id: 'subscribers', label: 'Email Subscribers' },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="text-xs font-mono uppercase tracking-wider text-[#77736C]">
            Super Admin • Reader Intelligence
          </span>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#171717] mt-1">
            Reader Management
          </h1>
          <p className="text-sm text-[#55524D] mt-1">
            Live registered accounts from Supabase Auth, reading activity, feedback, and explicit email opt-ins.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={fetchData}
          disabled={isLoading}
          className="inline-flex items-center gap-2 self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </Button>
      </div>

      {/* Migration warnings if any new table isn't deployed yet */}
      {data?.warnings && data.warnings.length > 0 && (
        <div className="p-4 bg-amber-50 border border-amber-300 rounded-sm text-amber-900 text-sm flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-700" />
          <div className="space-y-1">
            <p className="font-semibold">Migration Pending</p>
            <ul className="list-disc pl-4 space-y-0.5 text-xs">
              {data.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {errorMessage && (
        <div className="p-4 bg-rose-50 border border-rose-300 rounded-sm text-rose-900 text-sm">
          {errorMessage}
        </div>
      )}

      {/* KPI Summary Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="bg-white border border-[#E8E2D8] rounded-sm p-4 shadow-2xs space-y-2"
            >
              <div className="flex items-center justify-between text-[#77736C]">
                <Icon className="w-4 h-4 text-[#B58A55]" />
              </div>
              <div className="font-serif text-2xl font-bold text-[#171717]">
                {card.value}
              </div>
              <div className="text-[11px] font-mono uppercase tracking-wider text-[#55524D] leading-tight">
                {card.label}
              </div>
              {card.sub && (
                <div className="text-[11px] font-mono text-[#77736C]">{card.sub}</div>
              )}
            </div>
          );
        })}
      </div>

      {/* Main Tabbed Panel */}
      <div className="bg-white border border-[#E8E2D8] rounded-sm shadow-2xs overflow-hidden">
        {/* Tabs */}
        <div className="border-b border-[#E8E2D8] px-4 pt-3 flex items-center gap-1 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => handleTabChange(t.id)}
              className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
                tab === t.id
                  ? 'border-[#171717] text-[#171717] font-semibold'
                  : 'border-transparent text-[#77736C] hover:text-[#171717]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Filters Toolbar */}
        <div className="p-4 border-b border-[#F0EBE1] bg-[#FAF8F5] flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[200px]">
            <label className="block text-[10px] font-mono uppercase tracking-wider text-[#77736C] mb-1">
              Search
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-[#77736C] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, email, magazine..."
                className="w-full pl-8 pr-3 py-1.5 text-sm bg-white border border-[#E8E2D8] rounded-sm focus:outline-none focus:border-[#171717]"
              />
            </div>
          </div>

          {tab === 'readers' && (
            <div>
              <label className="block text-[10px] font-mono uppercase tracking-wider text-[#77736C] mb-1">
                Provider
              </label>
              <select
                value={provider}
                onChange={(e) => {
                  setProvider(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-1.5 text-sm bg-white border border-[#E8E2D8] rounded-sm"
              >
                <option value="all">All Providers</option>
                {(data?.availableProviders || []).map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          )}

          {(tab === 'readers' || tab === 'subscribers') && (
            <div>
              <label className="block text-[10px] font-mono uppercase tracking-wider text-[#77736C] mb-1">
                Subscription
              </label>
              <select
                value={subscriptionStatus}
                onChange={(e) => {
                  setSubscriptionStatus(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-1.5 text-sm bg-white border border-[#E8E2D8] rounded-sm"
              >
                <option value="all">All</option>
                <option value="subscribed">Subscribed</option>
                <option value="unsubscribed">Unsubscribed</option>
                {tab === 'readers' && <option value="none">No preference</option>}
              </select>
            </div>
          )}

          {(tab === 'activity' || tab === 'feedback') && (
            <div>
              <label className="block text-[10px] font-mono uppercase tracking-wider text-[#77736C] mb-1">
                Magazine
              </label>
              <select
                value={magazineId}
                onChange={(e) => {
                  setMagazineId(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-1.5 text-sm bg-white border border-[#E8E2D8] rounded-sm max-w-[200px]"
              >
                <option value="all">All Magazines</option>
                {(data?.availableMagazines || []).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {tab === 'feedback' && (
            <div>
              <label className="block text-[10px] font-mono uppercase tracking-wider text-[#77736C] mb-1">
                Rating
              </label>
              <select
                value={rating}
                onChange={(e) => {
                  setRating(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-1.5 text-sm bg-white border border-[#E8E2D8] rounded-sm"
              >
                <option value="all">All Ratings</option>
                {[5, 4, 3, 2, 1].map((r) => (
                  <option key={r} value={String(r)}>
                    {r} Stars
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-[10px] font-mono uppercase tracking-wider text-[#77736C] mb-1">
              From
            </label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 text-sm bg-white border border-[#E8E2D8] rounded-sm"
            />
          </div>

          <div>
            <label className="block text-[10px] font-mono uppercase tracking-wider text-[#77736C] mb-1">
              To
            </label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 text-sm bg-white border border-[#E8E2D8] rounded-sm"
            />
          </div>

          <button
            type="button"
            onClick={resetFilters}
            className="text-xs font-mono uppercase tracking-wider text-[#77736C] hover:text-[#171717] underline pb-2"
          >
            Reset
          </button>
        </div>

        {/* Table Content */}
        <div className="overflow-x-auto">
          {isLoading && !data ? (
            <div className="p-12 text-center text-sm font-mono text-[#77736C]">
              Loading reader data...
            </div>
          ) : tab === 'readers' ? (
            <table className="w-full text-sm">
              <thead className="bg-[#FAF8F5] text-[11px] font-mono uppercase tracking-wider text-[#55524D] border-b border-[#E8E2D8]">
                <tr>
                  <th className="text-left px-4 py-3">Reader</th>
                  <th className="text-left px-4 py-3">Provider</th>
                  <th className="text-left px-4 py-3">Created</th>
                  <th className="text-left px-4 py-3">Last Sign-In</th>
                  <th className="text-left px-4 py-3">Sessions</th>
                  <th className="text-left px-4 py-3">Feedback</th>
                  <th className="text-left px-4 py-3">Email Opt-In</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EBE1]">
                {(data?.readers || []).length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-[#77736C]">
                      No registered readers match the current filters.
                    </td>
                  </tr>
                ) : (
                  (data?.readers || []).map((r) => (
                    <tr key={r.id} className="hover:bg-[#FAF8F5]">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          {r.avatarUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={r.avatarUrl}
                              alt={r.name}
                              className="w-8 h-8 rounded-full object-cover border border-[#E8E2D8]"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-[#171717] text-[#F8F6F1] flex items-center justify-center text-xs font-serif font-semibold">
                              {(r.name || 'R').charAt(0).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-medium text-[#171717] truncate">{r.name}</div>
                            <div className="text-xs text-[#55524D] truncate">{r.email}</div>
                            <div className="text-[10px] font-mono text-[#77736C] truncate">{r.id}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="outline" className="text-[11px] uppercase font-mono">
                          {r.provider}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs font-mono text-[#55524D] whitespace-nowrap">
                        {formatDate(r.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-xs font-mono text-[#55524D] whitespace-nowrap">
                        {formatDate(r.lastSignInAt)}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#171717]">{r.sessionCount}</td>
                      <td className="px-4 py-3 font-mono text-[#171717]">{r.feedbackCount}</td>
                      <td className="px-4 py-3">
                        {r.subscriptionStatus === 'subscribed' ? (
                          <Badge className="bg-emerald-50 text-emerald-800 border-emerald-200 text-[11px]">
                            Subscribed
                          </Badge>
                        ) : r.subscriptionStatus === 'unsubscribed' ? (
                          <Badge variant="outline" className="text-[11px] text-[#77736C]">
                            Unsubscribed
                          </Badge>
                        ) : (
                          <span className="text-xs text-[#9A948A]">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : tab === 'activity' ? (
            <table className="w-full text-sm">
              <thead className="bg-[#FAF8F5] text-[11px] font-mono uppercase tracking-wider text-[#55524D] border-b border-[#E8E2D8]">
                <tr>
                  <th className="text-left px-4 py-3">Reader</th>
                  <th className="text-left px-4 py-3">Magazine</th>
                  <th className="text-left px-4 py-3">Started</th>
                  <th className="text-left px-4 py-3">Pages</th>
                  <th className="text-left px-4 py-3">Duration</th>
                  <th className="text-left px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EBE1]">
                {(data?.activity || []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-[#77736C]">
                      No reading activity recorded yet.
                    </td>
                  </tr>
                ) : (
                  (data?.activity || []).map((a) => (
                    <tr key={a.id} className="hover:bg-[#FAF8F5]">
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#171717]">{a.readerName}</div>
                        <div className="text-xs text-[#55524D]">{a.readerEmail}</div>
                      </td>
                      <td className="px-4 py-3 font-medium text-[#171717]">{a.magazineTitle}</td>
                      <td className="px-4 py-3 text-xs font-mono text-[#55524D] whitespace-nowrap">
                        {formatDate(a.startedAt)}
                      </td>
                      <td className="px-4 py-3 text-xs font-mono text-[#55524D]">
                        {a.pagesVisitedCount} visited (last p.{a.lastPageReached}/{a.totalPages})
                      </td>
                      <td className="px-4 py-3 text-xs font-mono text-[#171717]">
                        {formatDuration(a.durationSeconds)}
                      </td>
                      <td className="px-4 py-3">
                        {a.isCompleted ? (
                          <Badge className="bg-emerald-50 text-emerald-800 border-emerald-200 text-[11px]">
                            Completed
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[11px] text-[#55524D]">
                            In Progress
                          </Badge>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : tab === 'feedback' ? (
            <table className="w-full text-sm">
              <thead className="bg-[#FAF8F5] text-[11px] font-mono uppercase tracking-wider text-[#55524D] border-b border-[#E8E2D8]">
                <tr>
                  <th className="text-left px-4 py-3">Reader</th>
                  <th className="text-left px-4 py-3">Magazine</th>
                  <th className="text-left px-4 py-3">Rating</th>
                  <th className="text-left px-4 py-3">Comment</th>
                  <th className="text-left px-4 py-3">Submitted</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EBE1]">
                {(data?.feedback || []).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-[#77736C]">
                      No feedback submissions found.
                    </td>
                  </tr>
                ) : (
                  (data?.feedback || []).map((f) => (
                    <tr key={f.id} className="hover:bg-[#FAF8F5]">
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#171717]">{f.readerName}</div>
                        <div className="text-xs text-[#55524D]">{f.readerEmail}</div>
                      </td>
                      <td className="px-4 py-3 font-medium text-[#171717]">{f.magazineTitle}</td>
                      <td className="px-4 py-3">
                        {f.rating ? (
                          <span className="inline-flex items-center gap-1 font-mono text-xs text-[#171717]">
                            <Star className="w-3.5 h-3.5 fill-[#B58A55] text-[#B58A55]" />
                            {f.rating}/5
                          </span>
                        ) : (
                          <span className="text-xs text-[#9A948A]">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm text-[#33312E] max-w-md space-y-1.5">
                        {f.likedNotes && (
                          <div>
                            <span className="text-[10px] font-mono uppercase tracking-wider text-[#77736C] block">
                              Liked
                            </span>
                            <span>{f.likedNotes}</span>
                          </div>
                        )}
                        {f.suggestions && (
                          <div>
                            <span className="text-[10px] font-mono uppercase tracking-wider text-[#77736C] block">
                              Suggestions
                            </span>
                            <span>{f.suggestions}</span>
                          </div>
                        )}
                        {f.comment && (
                          <div>
                            {(f.likedNotes || f.suggestions) && (
                              <span className="text-[10px] font-mono uppercase tracking-wider text-[#77736C] block">
                                Comments
                              </span>
                            )}
                            <span>{f.comment}</span>
                          </div>
                        )}
                        {!f.likedNotes && !f.suggestions && !f.comment && (
                          <span className="text-[#9A948A]">Rating only</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs font-mono text-[#55524D] whitespace-nowrap">
                        {formatDate(f.createdAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-[#FAF8F5] text-[11px] font-mono uppercase tracking-wider text-[#55524D] border-b border-[#E8E2D8]">
                <tr>
                  <th className="text-left px-4 py-3">Reader</th>
                  <th className="text-left px-4 py-3">Status</th>
                  <th className="text-left px-4 py-3">Subscribed Date</th>
                  <th className="text-left px-4 py-3">Unsubscribed Date</th>
                  <th className="text-left px-4 py-3">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EBE1]">
                {(data?.subscribers || []).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-[#77736C]">
                      No email notification preferences recorded yet.
                    </td>
                  </tr>
                ) : (
                  (data?.subscribers || []).map((s) => (
                    <tr key={s.id} className="hover:bg-[#FAF8F5]">
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#171717]">{s.readerName}</div>
                        <div className="text-xs text-[#55524D]">{s.email}</div>
                      </td>
                      <td className="px-4 py-3">
                        {s.status === 'subscribed' ? (
                          <Badge className="bg-emerald-50 text-emerald-800 border-emerald-200 text-[11px]">
                            Subscribed
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[11px] text-[#77736C]">
                            Unsubscribed
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs font-mono text-[#55524D] whitespace-nowrap">
                        {formatDate(s.subscribedAt)}
                      </td>
                      <td className="px-4 py-3 text-xs font-mono text-[#55524D] whitespace-nowrap">
                        {formatDate(s.unsubscribedAt)}
                      </td>
                      <td className="px-4 py-3 text-xs font-mono text-[#77736C]">{s.source}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination Footer */}
        {pagination && pagination.totalPages > 1 && (
          <div className="px-4 py-3 border-t border-[#E8E2D8] bg-[#FAF8F5] flex items-center justify-between text-xs font-mono text-[#55524D]">
            <span>
              Page {pagination.page} of {pagination.totalPages} ({pagination.totalItems} records)
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={pagination.page <= 1 || isLoading}
                className="px-2.5 py-1 text-xs"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                disabled={pagination.page >= pagination.totalPages || isLoading}
                className="px-2.5 py-1 text-xs"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
