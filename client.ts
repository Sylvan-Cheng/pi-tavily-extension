/**
 * Tavily API HTTP Client
 *
 * Handles all communication with the Tavily REST API.
 * Base URL: https://api.tavily.com
 * Auth: Bearer token via TAVILY_API_KEY env var.
 */

import type {
  TavilySearchParams,
  TavilySearchResponse,
  TavilyExtractParams,
  TavilyExtractResponse,
  TavilyCrawlParams,
  TavilyCrawlResponse,
  TavilyMapParams,
  TavilyMapResponse,
  TavilyResearchParams,
  TavilyResearchCreateResponse,
  TavilyResearchStatusResponse,
  TavilyResearchCompleteResponse,
  TavilyUsageResponse,
} from "./types";

const BASE_URL = "https://api.tavily.com";

export class TavilyClient {
  private apiKey: string;

  constructor(apiKey?: string) {
    const key = apiKey ?? process.env.TAVILY_API_KEY;
    if (!key) {
      throw new Error(
        "TAVILY_API_KEY environment variable is required. " +
        "Get your free API key at https://app.tavily.com"
      );
    }
    this.apiKey = key;
  }

  private async request<T>(
    method: "GET" | "POST",
    path: string,
    body?: unknown,
    signal?: AbortSignal
  ): Promise<T> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      "Content-Type": "application/json",
    };

    const response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal,
    });

    if (!response.ok) {
      const errorBody = await response.text();
      let errorMsg: string;
      try {
        const parsed = JSON.parse(errorBody);
        errorMsg = parsed.detail?.error ?? errorBody;
      } catch {
        errorMsg = errorBody;
      }
      throw new Error(`Tavily API error (${response.status}): ${errorMsg}`);
    }

    return response.json() as Promise<T>;
  }

  /** Execute a web search query */
  async search(
    params: TavilySearchParams,
    signal?: AbortSignal
  ): Promise<TavilySearchResponse> {
    return this.request<TavilySearchResponse>("POST", "/search", params, signal);
  }

  /** Extract content from one or more URLs */
  async extract(
    params: TavilyExtractParams,
    signal?: AbortSignal
  ): Promise<TavilyExtractResponse> {
    return this.request<TavilyExtractResponse>("POST", "/extract", params, signal);
  }

  /** Crawl a website starting from a base URL */
  async crawl(
    params: TavilyCrawlParams,
    signal?: AbortSignal
  ): Promise<TavilyCrawlResponse> {
    return this.request<TavilyCrawlResponse>("POST", "/crawl", params, signal);
  }

  /** Map a website's URL structure */
  async map(
    params: TavilyMapParams,
    signal?: AbortSignal
  ): Promise<TavilyMapResponse> {
    return this.request<TavilyMapResponse>("POST", "/map", params, signal);
  }

  /** Create a research task (async, returns request_id) */
  async createResearch(
    params: TavilyResearchParams,
    signal?: AbortSignal
  ): Promise<TavilyResearchCreateResponse> {
    return this.request<TavilyResearchCreateResponse>(
      "POST",
      "/research",
      { ...params, stream: false },
      signal
    );
  }

  /** Get research task status */
  async getResearchStatus(
    requestId: string,
    signal?: AbortSignal
  ): Promise<TavilyResearchStatusResponse> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      "Content-Type": "application/json",
    };

    const response = await fetch(`${BASE_URL}/research/${requestId}`, {
      method: "GET",
      headers,
      signal,
    });

    // 202 = still pending/in_progress (not an error)
    if (response.status === 202) {
      const body = await response.json();
      return body as TavilyResearchStatusResponse;
    }

    if (!response.ok) {
      const errorBody = await response.text();
      let errorMsg: string;
      try {
        const parsed = JSON.parse(errorBody);
        errorMsg = parsed.detail?.error ?? errorBody;
      } catch {
        errorMsg = errorBody;
      }
      throw new Error(`Tavily API error (${response.status}): ${errorMsg}`);
    }

    return response.json() as Promise<TavilyResearchStatusResponse>;
  }

  /**
   * Create a research task and poll until completion.
   * Returns the completed research result.
   */
  async researchAndWait(
    params: TavilyResearchParams,
    signal?: AbortSignal,
    onProgress?: (status: string) => void
  ): Promise<TavilyResearchCompleteResponse> {
    onProgress?.("Creating research task...");

    const createResponse = await this.createResearch(params, signal);
    const requestId = createResponse.request_id;
    onProgress?.(`Research task created: ${requestId}. Waiting for results...`);

    const maxAttempts = 120; // Max ~10 minutes with 5s intervals
    const pollInterval = 5000;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (signal?.aborted) {
        throw new Error("Research was aborted");
      }

      await sleep(pollInterval, signal);

      const status = await this.getResearchStatus(requestId, signal);

      if (status.status === "completed") {
        onProgress?.("Research completed!");
        return status as TavilyResearchCompleteResponse;
      }

      if (status.status === "failed") {
        throw new Error(`Research task ${requestId} failed`);
      }

      // pending or in_progress — continue polling
      onProgress?.(`Research status: ${status.status} (attempt ${attempt + 1}/${maxAttempts})...`);
    }

    throw new Error(
      `Research task ${requestId} did not complete within the timeout period. ` +
      `You can check its status later with the request_id.`
    );
  }

  /** Get API key and account usage details */
  async usage(signal?: AbortSignal): Promise<TavilyUsageResponse> {
    return this.request<TavilyUsageResponse>("GET", "/usage", undefined, signal);
  }
}

/** Sleep helper with optional AbortSignal */
function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    if (signal) {
      signal.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(new DOMException("Aborted", "AbortError"));
      }, { once: true });
    }
  });
}
