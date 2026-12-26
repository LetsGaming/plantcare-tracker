type SourceStatus = "ok" | "degraded" | "failing" | "unknown";

type SourceKind = "sales" | "search";

interface SourceIssue {
  code: "images_missing" | "images_unreachable" | "old_price_missing" | "names_missing";
  affected: number;
  total: number;
}

interface SourceHealth {
  key: string;
  kind: SourceKind;
  seller: string;
  status: SourceStatus;
  checking: boolean;
  strategy: string | null;
  itemCount: number | null;
  consecutiveFailures: number;
  lastSuccessAt?: string;
  lastFailureAt?: string;
  lastError?: string;
  issues: SourceIssue[];
}

interface APICheckAccepted {
  key: string;
  checking: boolean;
}

interface APISourceHealth {
  source_key: string;
  kind: SourceKind;
  seller: string;
  status: SourceStatus;
  checking: boolean;
  active_strategy: string | null;
  last_item_count: number | null;
  consecutive_failures: number;
  last_success_at: string | null;
  last_failure_at: string | null;
  last_error: string | null;
  issues?: SourceIssue[];
  updated_at: string;
}
