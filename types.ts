/**
 * Tavily API Type Definitions
 */

// ── Search ──────────────────────────────────────────────
export interface TavilySearchParams {
  query: string;
  search_depth?: "basic" | "advanced" | "fast" | "ultra-fast";
  chunks_per_source?: number;
  max_results?: number;
  topic?: "general" | "news" | "finance";
  time_range?: "day" | "week" | "month" | "year";
  start_date?: string;
  end_date?: string;
  include_answer?: boolean | "basic" | "advanced";
  include_raw_content?: boolean | "markdown" | "text";
  include_images?: boolean;
  include_image_descriptions?: boolean;
  include_favicon?: boolean;
  include_domains?: string[];
  exclude_domains?: string[];
  country?: string;
  auto_parameters?: boolean;
  safe_search?: boolean;
  include_usage?: boolean;
}

export interface TavilySearchResult {
  title: string;
  url: string;
  content: string;
  score: number;
  raw_content?: string | null;
  favicon?: string;
  images?: { url: string; description?: string }[];
}

export interface TavilySearchResponse {
  query: string;
  answer?: string;
  images: { url: string; description?: string }[];
  results: TavilySearchResult[];
  auto_parameters?: Record<string, unknown>;
  response_time: number;
  usage?: { credits: number };
  request_id: string;
}

// ── Extract ─────────────────────────────────────────────
export interface TavilyExtractParams {
  urls: string | string[];
  query?: string;
  chunks_per_source?: number;
  extract_depth?: "basic" | "advanced";
  include_images?: boolean;
  include_favicon?: boolean;
  format?: "markdown" | "text";
  timeout?: number;
  include_usage?: boolean;
}

export interface TavilyExtractResult {
  url: string;
  raw_content: string;
  images?: string[];
  favicon?: string;
}

export interface TavilyExtractFailedResult {
  url: string;
  error: string;
}

export interface TavilyExtractResponse {
  results: TavilyExtractResult[];
  failed_results: TavilyExtractFailedResult[];
  response_time: number;
  usage?: { credits: number };
  request_id: string;
}

// ── Crawl ───────────────────────────────────────────────
export interface TavilyCrawlParams {
  url: string;
  instructions?: string;
  chunks_per_source?: number;
  max_depth?: number;
  max_breadth?: number;
  limit?: number;
  select_paths?: string[];
  select_domains?: string[];
  exclude_paths?: string[];
  exclude_domains?: string[];
  allow_external?: boolean;
  include_images?: boolean;
  extract_depth?: "basic" | "advanced";
  format?: "markdown" | "text";
  include_favicon?: boolean;
  timeout?: number;
  include_usage?: boolean;
}

export interface TavilyCrawlResult {
  url: string;
  raw_content: string;
  favicon?: string;
}

export interface TavilyCrawlResponse {
  base_url: string;
  results: TavilyCrawlResult[];
  response_time: number;
  usage?: { credits: number };
  request_id: string;
}

// ── Map ─────────────────────────────────────────────────
export interface TavilyMapParams {
  url: string;
  instructions?: string;
  max_depth?: number;
  max_breadth?: number;
  limit?: number;
  select_paths?: string[];
  select_domains?: string[];
  exclude_paths?: string[];
  exclude_domains?: string[];
  allow_external?: boolean;
  timeout?: number;
  include_usage?: boolean;
}

export interface TavilyMapResponse {
  base_url: string;
  results: string[];
  response_time: number;
  usage?: { credits: number };
  request_id: string;
}

// ── Research ────────────────────────────────────────────
export interface TavilyResearchParams {
  input: string;
  model?: "mini" | "pro" | "auto";
  stream?: boolean;
  output_schema?: Record<string, unknown>;
  citation_format?: "numbered" | "mla" | "apa" | "chicago";
}

export interface TavilyResearchCreateResponse {
  request_id: string;
  created_at: string;
  status: "pending";
  input: string;
  model: string;
  response_time: number;
}

export interface TavilyResearchSource {
  title: string;
  url: string;
  favicon?: string;
}

export interface TavilyResearchCompleteResponse {
  request_id: string;
  created_at: string;
  status: "completed";
  content: string | Record<string, unknown>;
  sources: TavilyResearchSource[];
  response_time: number;
}

export interface TavilyResearchFailedResponse {
  request_id: string;
  status: "failed";
  response_time: number;
}

export type TavilyResearchStatusResponse =
  | TavilyResearchCompleteResponse
  | TavilyResearchFailedResponse
  | { request_id: string; status: "pending" | "in_progress"; response_time: number };

// ── Usage ───────────────────────────────────────────────
export interface TavilyUsageResponse {
  key: {
    usage: number;
    limit: number | null;
    search_usage: number;
    extract_usage: number;
    crawl_usage: number;
    map_usage: number;
    research_usage: number;
  };
  account?: {
    current_plan: string;
    plan_usage: number;
    plan_limit: number;
    paygo_usage: number;
    paygo_limit: number;
    search_usage: number;
    extract_usage: number;
    crawl_usage: number;
    map_usage: number;
    research_usage: number;
  };
}
