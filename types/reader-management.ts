export type ReaderManagementTab = 'readers' | 'activity' | 'feedback' | 'subscribers';

export interface ReaderSummaryStats {
  totalRegisteredReaders: number;
  activeReaders7d: number;
  activeReaders30d: number;
  totalReadingSessions: number;
  totalMagazineReads: number;
  totalFeedbackResponses: number;
  averageRating: number | null;
  totalEmailSubscribers: number;
  totalUnsubscribed: number;
}

export interface RegisteredReaderRecord {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  provider: string;
  createdAt: string;
  lastSignInAt: string | null;
  subscriptionStatus: 'subscribed' | 'unsubscribed' | 'none';
  sessionCount: number;
  feedbackCount: number;
}

export interface ReadingActivityRecord {
  id: string;
  userId: string;
  readerEmail: string;
  readerName: string;
  magazineId: string;
  magazineTitle: string;
  magazineSlug: string | null;
  startedAt: string;
  endedAt: string | null;
  pagesVisitedCount: number;
  lastPageReached: number;
  totalPages: number;
  durationSeconds: number;
  isCompleted: boolean;
}

export interface FeedbackRecord {
  id: string;
  userId: string;
  readerEmail: string;
  readerName: string;
  magazineId: string;
  magazineTitle: string;
  rating: number | null;
  likedNotes: string | null;
  suggestions: string | null;
  comment: string | null;
  createdAt: string;
}

export interface SubscriberRecord {
  id: string;
  userId: string;
  email: string;
  readerName: string;
  status: 'subscribed' | 'unsubscribed';
  subscribedAt: string | null;
  unsubscribedAt: string | null;
  source: string;
  updatedAt: string;
}

export interface ReaderManagementPagination {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface ReaderManagementResponse {
  stats: ReaderSummaryStats;
  tab: ReaderManagementTab;
  pagination: ReaderManagementPagination;
  availableProviders: string[];
  availableMagazines: { id: string; title: string }[];
  readers?: RegisteredReaderRecord[];
  activity?: ReadingActivityRecord[];
  feedback?: FeedbackRecord[];
  subscribers?: SubscriberRecord[];
  warnings?: string[];
}
