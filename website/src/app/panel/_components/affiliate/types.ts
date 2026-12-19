// Typy danych programu partnerskiego (odpowiedz GET /api/user/affiliate).
// Kwoty zawsze w groszach PLN.

export type TierKey = "start" | "bronze" | "silver" | "gold" | "diamond";
export type Tier = { key: TierKey; minUnits: number; pct: number };
export type Balance = {
  pendingCents: number;
  availableCents: number;
  earnedTotalCents: number;
  paidOutCents: number;
  units: number;
};
export type CommissionStatus = "pending" | "available" | "reversed";
export type Commission = {
  orderNumber: string | null;
  units: number;
  pct: number;
  amountCents: number;
  status: CommissionStatus;
  createdAt: number;
  availableAt: number;
};
export type Payout = {
  kind: "tokens" | "cash" | string;
  amountCents: number;
  tokens: number | null;
  status: string;
  createdAt: number;
  processedAt: number | null;
  iban?: string | null;
};
export type AffiliateConfig = {
  buyerDiscountPct: number;
  holdDays: number;
  minCashCents: number;
  minTokenCents: number;
  tokensPerGrosz: number;
  productCents: number;
};
export type AffiliateData = {
  ok: boolean;
  code: string | null;
  active: boolean;
  tiers: Tier[];
  tier: Tier;
  next: Tier | null;
  units: number;
  balance: Balance;
  commissions: Commission[];
  payouts: Payout[];
  config: AffiliateConfig;
  shareUrl: string | null;
};
