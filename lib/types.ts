export type TripStatus = 'ACTIVE' | 'CLOSED';
export type MemberRole = 'ADMIN' | 'MEMBER';
export type MemberStatus = 'ACTIVE' | 'PENDING_INVITE' | 'GHOST';
export type SplitType =
  | 'EQUAL'
  | 'EXACT'
  | 'PERCENT'
  | 'SHARES'
  | 'FULL_FOR_OTHER';
export type FxSource = 'API' | 'MANUAL' | 'FIXED' | 'IDENTITY';
export type SettlementType = 'PARTIAL' | 'FINAL';
export type SettlementStatus = 'OPEN' | 'COMPLETED';
export type TransferStatus = 'PENDING' | 'MARKED_PAID_BY_DEBTOR' | 'CONFIRMED';

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export interface SerializedPaymentProfile {
  id: string;
  title: string;
  emoji: string;
  details: string;
  isDefault: boolean;
  sortOrder: number;
}

export interface SerializedMember {
  id: string;
  userId: string | null;
  invitedEmail: string | null; // only populated for ADMIN or self
  displayName: string;
  avatarUrl: string | null;
  avatarType: string | null;
  avatarValue: string | null;
  role: MemberRole;
  status: MemberStatus;
  paymentProfileId: string | null;
  /** NEVER populated when status !== 'ACTIVE' */
  effectivePaymentDetails: string | null;
  effectivePaymentTitle: string | null;
  effectivePaymentEmoji: string | null;
  customPaymentDetails: string | null; // only populated for self
  homeSortOrder: number | null;
  joinedAt: string | null;
}

export interface SerializedCategory {
  id: string;
  name: string;
  icon: string;
  color: string;
  sortOrder: number;
  isArchived: boolean;
}

export interface SerializedPayer {
  memberId: string;
  displayName: string;
  amount: number;
  baseAmount: number;
}

export interface SerializedSplit {
  memberId: string;
  displayName: string;
  amount: number;
  baseAmount: number;
  percentage: number | null;
  shares: number | null;
}

export interface SerializedExpense {
  id: string;
  tripId: string;
  clientId: string | null;
  settlementId: string | null;
  title: string | null;
  categoryId: string | null;
  categoryName: string | null;
  categoryIcon: string | null;
  categoryColor: string | null;
  location: string | null;
  notes: string | null;
  amount: number;
  currency: string;
  fxRateToBase: number;
  baseAmount: number;
  fxSource: FxSource;
  splitType: SplitType;
  occurredAt: string;
  createdAt: string;
  updatedAt: string;
  createdById: string;
  createdByName: string;
  isPreTrip: boolean;
  payers: SerializedPayer[];
  splits: SerializedSplit[];
}

export interface MemberNetRow {
  memberId: string;
  displayName: string;
  status: MemberStatus;
  avatarUrl: string | null;
  avatarType: string | null;
  avatarValue: string | null;
  paidBase: number;
  consumedBase: number;
  transfersOutBase: number;
  transfersInBase: number;
  netBase: number;
  effectivePaymentDetails: string | null;
  effectivePaymentTitle: string | null;
  effectivePaymentEmoji: string | null;
}

export interface DebtEdge {
  fromMemberId: string;
  fromName: string;
  toMemberId: string;
  toName: string;
  amountBase: number;
}

export interface SerializedTransfer {
  id: string;
  tripId: string;
  settlementId: string | null;
  fromMemberId: string;
  fromName: string;
  fromUserId: string | null;
  fromStatus: MemberStatus;
  toMemberId: string;
  toName: string;
  toUserId: string | null;
  toStatus: MemberStatus;
  toPaymentDetails: string | null;
  toPaymentTitle: string | null;
  toPaymentEmoji: string | null;
  amount: number;
  currency: string;
  baseAmount: number;
  status: TransferStatus;
  notes: string | null;
  markedPaidAt: string | null;
  markedPaidByName: string | null;
  confirmedAt: string | null;
  confirmedByName: string | null;
  createdAt: string;
}

export interface SerializedSettlement {
  id: string;
  sequenceNumber: number;
  label: string;
  type: SettlementType;
  currency: string;
  fxRateFromBase: number;
  fxSource: FxSource;
  status: SettlementStatus;
  expenseCount: number;
  beforeEdges: DebtEdge[];
  afterEdges: DebtEdge[];
  createdByName: string;
  completedAt: string | null;
  createdAt: string;
  transfers: SerializedTransfer[];
}

export interface SerializedInvitation {
  id: string;
  email: string;
  memberId: string | null;
  status: string;
  expiresAt: string;
  createdAt: string;
}

export interface SerializedInviteLink {
  id: string;
  token: string;
  maxUses: number | null;
  usesCount: number;
  isActive: boolean;
  expiresAt: string | null;
  createdAt: string;
}

export interface SerializedAuditLog {
  id: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  diffJson: Record<string, unknown> | null;
  createdAt: string;
}

export interface TripSummaryCard {
  id: string;
  name: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  baseCurrency: string;
  allowedCurrencies: string[];
  status: TripStatus;
  memberCount: number;
  myRole: MemberRole;
  myNetBase: number;
  suggestedPayerName: string | null;
  pendingConfirmationsCount: number;
  totalSpentBase: number;
  expenseCount: number;
  homeSortOrder: number | null;
  phase: 'active' | 'upcoming' | 'past';
}

export interface TripDetailDTO {
  id: string;
  name: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  baseCurrency: string;
  allowedCurrencies: string[];
  arsRateSource: string;
  fixedFxRates: Record<string, number>;
  requireReceiverConfirm: boolean;
  budgetPerPerson: number | null;
  status: TripStatus;
  closedAt: string | null;
  createdAt: string;
  myUserId: string;
  myMemberId: string;
  myRole: MemberRole;
  members: SerializedMember[];
  categories: SerializedCategory[];
  expenses: SerializedExpense[];
  settlements: SerializedSettlement[];
  directTransfers: SerializedTransfer[];
  invitations: SerializedInvitation[]; // admin only (empty for member)
  inviteLinks: SerializedInviteLink[]; // admin only (empty for member)
  auditLogs: SerializedAuditLog[];
  openNets: MemberNetRow[];
  totalNets: MemberNetRow[];
  openBeforeEdges: DebtEdge[];
  openAfterEdges: DebtEdge[];
  totalSpentBase: number;
  unconsolidatedExpenseCount: number;
  unconfirmedTransfersCount: number;
  canCloseTrip: boolean;
  myPaymentProfiles: SerializedPaymentProfile[];
}

export interface OfflineExpensePayload {
  clientId: string;
  tripId: string;
  title: string | null;
  categoryId: string | null;
  location: string | null;
  notes: string | null;
  amount: number;
  currency: string;
  fxRateToBase: number | null;
  fxSource: FxSource;
  splitType: SplitType;
  occurredAt: string;
  payers: Array<{ memberId: string; amount: number }>;
  splits: Array<{
    memberId: string;
    amount?: number;
    percentage?: number;
    shares?: number;
  }>;
  queuedAt: string;
  syncError?: string;
}
