/**
 * Tavily Plugin for pi — Web Search & Research Tools
 *
 * Registers 6 custom tools that give the pi agent full access to the Tavily API:
 *   - tavily_search    — Web search with intelligent ranking
 *   - tavily_extract   — Extract full content from URLs
 *   - tavily_crawl     — Crawl websites with instructions
 *   - tavily_map       — Discover URL structure of websites
 *   - tavily_research  — Deep multi-source research with report generation
 *   - tavily_usage     — Check API credit usage and limits
 *
 * Setup:
 *   1. Set TAVILY_API_KEY environment variable (get key at https://app.tavily.com)
 *   2. Place this folder in ~/.pi/agent/extensions/ or .pi/extensions/
 *   3. Restart pi or run /reload
 *
 * For tool selection guidance, see .pi/skills/tool-routing/SKILL.md
 */

import { Type } from "typebox";
import { defineTool, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { TavilyClient } from "./client";

// Lazy-init client so missing API key doesn't crash extension load
let _client: TavilyClient | null = null;
function getClient(): TavilyClient {
  if (!_client) {
    _client = new TavilyClient();
  }
  return _client;
}

// ── Helper: format search results for the LLM ───────────
function formatSearchResults(data: {
  query: string;
  answer?: string;
  results: Array<{
    title: string;
    url: string;
    content: string;
    score: number;
    raw_content?: string | null;
  }>;
  response_time: number;
  usage?: { credits: number };
}): string {
  const lines: string[] = [];
  lines.push(`# Search Results for: "${data.query}"`);
  lines.push(`Response time: ${data.response_time}s`);
  if (data.usage) lines.push(`Credits used: ${data.usage.credits}`);
  lines.push("");

  if (data.answer) {
    lines.push("## AI-Generated Answer");
    lines.push(data.answer);
    lines.push("");
  }

  lines.push(`## Results (${data.results.length})`);
  for (let i = 0; i < data.results.length; i++) {
    const r = data.results[i];
    lines.push(`### ${i + 1}. ${r.title}`);
    lines.push(`**URL:** ${r.url}`);
    lines.push(`**Relevance:** ${(r.score * 100).toFixed(1)}%`);
    lines.push("");
    lines.push(r.content);
    if (r.raw_content) {
      lines.push("");
      lines.push("---");
      lines.push("### Full Content (raw)");
      const truncated = r.raw_content.length > 3000
        ? r.raw_content.slice(0, 3000) + "\n\n... (truncated)"
        : r.raw_content;
      lines.push(truncated);
    }
    lines.push("");
  }

  return lines.join("\n");
}

// ── Helper: format extract results ──────────────────────
function formatExtractResults(data: {
  results: Array<{ url: string; raw_content: string }>;
  failed_results: Array<{ url: string; error: string }>;
  response_time: number;
  usage?: { credits: number };
}): string {
  const lines: string[] = [];
  lines.push(`# Extracted Content`);
  lines.push(`Response time: ${data.response_time}s`);
  if (data.usage) lines.push(`Credits used: ${data.usage.credits}`);
  lines.push("");

  for (const r of data.results) {
    lines.push(`## ${r.url}`);
    lines.push("");
    const truncated = r.raw_content.length > 5000
      ? r.raw_content.slice(0, 5000) + "\n\n... (truncated)"
      : r.raw_content;
    lines.push(truncated);
    lines.push("");
    lines.push("---");
    lines.push("");
  }

  if (data.failed_results.length > 0) {
    lines.push("## Failed Extractions");
    for (const f of data.failed_results) {
      lines.push(`- **${f.url}**: ${f.error}`);
    }
    lines.push("");
  }

  return lines.join("\n");
}

// ── Helper: format crawl results ────────────────────────
function formatCrawlResults(data: {
  base_url: string;
  results: Array<{ url: string; raw_content: string }>;
  response_time: number;
  usage?: { credits: number };
}): string {
  const lines: string[] = [];
  lines.push(`# Crawl Results for: ${data.base_url}`);
  lines.push(`Pages crawled: ${data.results.length}`);
  lines.push(`Response time: ${data.response_time}s`);
  if (data.usage) lines.push(`Credits used: ${data.usage.credits}`);
  lines.push("");

  for (let i = 0; i < data.results.length; i++) {
    const r = data.results[i];
    lines.push(`## ${i + 1}. ${r.url}`);
    lines.push("");
    const truncated = r.raw_content.length > 3000
      ? r.raw_content.slice(0, 3000) + "\n\n... (truncated)"
      : r.raw_content;
    lines.push(truncated);
    lines.push("");
    if (i < data.results.length - 1) lines.push("---");
    lines.push("");
  }

  return lines.join("\n");
}

// ── Helper: format map results ──────────────────────────
function formatMapResults(data: {
  base_url: string;
  results: string[];
  response_time: number;
  usage?: { credits: number };
}): string {
  const lines: string[] = [];
  lines.push(`# Site Map for: ${data.base_url}`);
  lines.push(`URLs discovered: ${data.results.length}`);
  lines.push(`Response time: ${data.response_time}s`);
  if (data.usage) lines.push(`Credits used: ${data.usage.credits}`);
  lines.push("");

  for (let i = 0; i < data.results.length; i++) {
    lines.push(`${i + 1}. ${data.results[i]}`);
    if (i >= 199) {
      lines.push(`... and ${data.results.length - 200} more URLs (truncated)`);
      break;
    }
  }

  return lines.join("\n");
}

// ── Helper: format research results ─────────────────────
function formatResearchResults(data: {
  request_id: string;
  content: string | Record<string, unknown>;
  sources: Array<{ title: string; url: string }>;
  response_time: number;
}): string {
  const lines: string[] = [];
  lines.push(`# Research Report`);
  lines.push(`Request ID: ${data.request_id}`);
  lines.push(`Response time: ${data.response_time}s`);
  lines.push(`Sources: ${data.sources.length}`);
  lines.push("");

  if (typeof data.content === "string") {
    lines.push(data.content);
  } else {
    lines.push("```json");
    lines.push(JSON.stringify(data.content, null, 2));
    lines.push("```");
  }
  lines.push("");

  if (data.sources.length > 0) {
    lines.push("## Sources");
    for (let i = 0; i < data.sources.length; i++) {
      const s = data.sources[i];
      lines.push(`${i + 1}. [${s.title}](${s.url})`);
    }
  }

  return lines.join("\n");
}

// ── Helper: format usage results ────────────────────────
function formatUsageResults(data: {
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
}): string {
  const lines: string[] = [];
  lines.push("# Tavily API Usage");
  lines.push("");

  lines.push("## API Key Usage");
  lines.push(`- Total credits used: ${data.key.usage}${data.key.limit ? ` / ${data.key.limit}` : " (unlimited)"}`);
  lines.push(`- Search: ${data.key.search_usage}`);
  lines.push(`- Extract: ${data.key.extract_usage}`);
  lines.push(`- Crawl: ${data.key.crawl_usage}`);
  lines.push(`- Map: ${data.key.map_usage}`);
  lines.push(`- Research: ${data.key.research_usage}`);

  if (data.account) {
    lines.push("");
    lines.push("## Account");
    lines.push(`- Plan: ${data.account.current_plan}`);
    lines.push(`- Plan usage: ${data.account.plan_usage} / ${data.account.plan_limit}`);
    lines.push(`- Pay-as-you-go: ${data.account.paygo_usage} / ${data.account.paygo_limit}`);
    lines.push(`- Search: ${data.account.search_usage}`);
    lines.push(`- Extract: ${data.account.extract_usage}`);
    lines.push(`- Crawl: ${data.account.crawl_usage}`);
    lines.push(`- Map: ${data.account.map_usage}`);
    lines.push(`- Research: ${data.account.research_usage}`);
  }

  return lines.join("\n");
}

// ── Extension Entry Point ───────────────────────────────
export default function tavilyExtension(pi: ExtensionAPI) {
  // ── 1. tavily_search ──────────────────────────────────
  pi.registerTool(
    defineTool({
      name: "tavily_search",
      label: "Tavily Search",
      description:
        "Search the web using Tavily's AI-optimized search engine. " +
        "Returns ranked results with content snippets. Best for finding current information, " +
        "news, facts, and answering questions that need real-time web data.",
      promptSnippet: "Search the web for current information on a query",
      promptGuidelines: [
        "Use tavily_search when you need to find recent or real-time information on the web.",
        "Use tavily_search instead of tavily_research for simple, targeted lookups that don't require deep multi-source analysis.",
        "Use tavily_search with search_depth=advanced when you need the most relevant and comprehensive results for complex queries.",
        "Use tavily_search with topic=news when looking for recent news or current events.",
        "Use tavily_search with topic=finance for financial/market-specific searches.",
        "Use tavily_search with include_raw_content=true when you need the full page content of search results.",
        "Use tavily_search with include_answer=true when you want an AI-generated summary answer alongside search results.",
        "Check the tool-routing skill when deciding between different search/scrape tools.",
      ],
      parameters: Type.Object({
        query: Type.String({ description: "The search query to execute" }),
        search_depth: Type.Optional(
          Type.Union([
            Type.Literal("basic"),
            Type.Literal("advanced"),
            Type.Literal("fast"),
            Type.Literal("ultra-fast"),
          ])
        ),
        max_results: Type.Optional(
          Type.Number({ description: "Maximum number of results (1-20, default 5)" })
        ),
        topic: Type.Optional(
          Type.Union([
            Type.Literal("general"),
            Type.Literal("news"),
            Type.Literal("finance"),
          ])
        ),
        time_range: Type.Optional(
          Type.Union([
            Type.Literal("day"),
            Type.Literal("week"),
            Type.Literal("month"),
            Type.Literal("year"),
          ])
        ),
        include_domains: Type.Optional(
          Type.Array(Type.String(), {
            description: "Only include results from these domains",
          })
        ),
        exclude_domains: Type.Optional(
          Type.Array(Type.String(), {
            description: "Exclude results from these domains",
          })
        ),
        include_answer: Type.Optional(
          Type.Union([Type.Boolean(), Type.Literal("basic"), Type.Literal("advanced")])
        ),
        include_raw_content: Type.Optional(
          Type.Union([Type.Boolean(), Type.Literal("markdown"), Type.Literal("text")])
        ),
        include_images: Type.Optional(
          Type.Boolean({ description: "Include images in results" })
        ),
      }),
      async execute(_toolCallId, params, signal, onUpdate) {
        const client = getClient();
        onUpdate?.({ content: [{ type: "text", text: `Searching for: "${params.query}"...` }] });

        const response = await client.search(
          {
            query: params.query,
            search_depth: params.search_depth,
            max_results: params.max_results ?? 10,
            topic: params.topic,
            time_range: params.time_range,
            include_domains: params.include_domains,
            exclude_domains: params.exclude_domains,
            include_answer: params.include_answer ?? "basic",
            include_raw_content: params.include_raw_content,
            include_images: params.include_images,
            include_usage: true,
          },
          signal
        );

        const text = formatSearchResults(response);

        return {
          content: [{ type: "text", text }],
          details: {
            query: response.query,
            resultCount: response.results.length,
            responseTime: response.response_time,
            credits: response.usage?.credits,
            requestId: response.request_id,
          },
        };
      },
    })
  );

  // ── 2. tavily_extract ─────────────────────────────────
  pi.registerTool(
    defineTool({
      name: "tavily_extract",
      label: "Tavily Extract",
      description:
        "Extract full page content from one or more URLs. " +
        "Returns cleaned content in markdown or plain text. Best for reading specific web pages " +
        "in detail after you have found their URLs via search or map.",
      promptSnippet: "Extract and read the full content of specific web pages by URL",
      promptGuidelines: [
        "Use tavily_extract when you have specific URLs and need to read their full content.",
        "Use tavily_extract for BATCH extraction — it accepts an array of URLs (up to 20).",
        "Use tavily_extract after tavily_search or tavily_map to read pages identified by their URLs.",
        "Use tavily_extract with extract_depth=advanced when pages contain tables or complex embedded content.",
        "Use tavily_extract with a query parameter to rerank content chunks by relevance to your question.",
        "Use tavily_crawl instead when you want to automatically discover and extract multiple pages from a website.",
        "Check the tool-routing skill when deciding between extract and scrape tools.",
      ],
      parameters: Type.Object({
        urls: Type.Union([
          Type.String({ description: "A single URL to extract" }),
          Type.Array(Type.String(), { description: "Multiple URLs to extract (max 20)" }),
        ]),
        extract_depth: Type.Optional(
          Type.Union([Type.Literal("basic"), Type.Literal("advanced")])
        ),
        format: Type.Optional(
          Type.Union([Type.Literal("markdown"), Type.Literal("text")])
        ),
        query: Type.Optional(
          Type.String({
            description: "A query to rerank extracted content chunks by relevance",
          })
        ),
        include_images: Type.Optional(Type.Boolean()),
      }),
      async execute(_toolCallId, params, signal, onUpdate) {
        const client = getClient();
        const urlList = Array.isArray(params.urls) ? params.urls : [params.urls];
        onUpdate?.({
          content: [{ type: "text", text: `Extracting ${urlList.length} URL(s)...` }],
        });

        const response = await client.extract(
          {
            urls: urlList,
            extract_depth: params.extract_depth,
            format: params.format,
            query: params.query,
            include_images: params.include_images,
            include_usage: true,
          },
          signal
        );

        const text = formatExtractResults(response);

        return {
          content: [{ type: "text", text }],
          details: {
            extractedCount: response.results.length,
            failedCount: response.failed_results.length,
            responseTime: response.response_time,
            credits: response.usage?.credits,
            failedUrls: response.failed_results.map((f) => f.url),
          },
        };
      },
    })
  );

  // ── 3. tavily_crawl ───────────────────────────────────
  pi.registerTool(
    defineTool({
      name: "tavily_crawl",
      label: "Tavily Crawl",
      description:
        "Crawl a website starting from a base URL, following links to discover and extract " +
        "content from multiple pages. Supports natural language instructions to guide the crawler. " +
        "Best for exploring documentation sites, researching a website's content in depth.",
      promptSnippet: "Crawl a website to discover and extract content from multiple pages",
      promptGuidelines: [
        "Use tavily_crawl when you need SYNCHRONOUS website crawling (returns results immediately, no polling needed).",
        "Use tavily_crawl for quick exploration of documentation sites, API references, or small websites.",
        "Use tavily_crawl with instructions (natural language) to focus the crawl on specific topics or sections.",
        "Use tavily_crawl with select_paths to restrict crawling to specific URL patterns (e.g., /docs/.*).",
        "Use tavily_crawl with max_depth to control how deep the crawler goes from the starting URL.",
        "Use tavily_crawl when you want simplicity — it's fire-and-forget with a 150s timeout.",
        "Use tavily_map instead when you only need to discover URLs without extracting their full content.",
        "Check the tool-routing skill when deciding between crawl tools.",
      ],
      parameters: Type.Object({
        url: Type.String({ description: "The root URL to start crawling from" }),
        instructions: Type.Optional(
          Type.String({
            description:
              "Natural language instructions for the crawler, e.g. 'Find all pages about the Python SDK'",
          })
        ),
        max_depth: Type.Optional(
          Type.Number({
            description: "Maximum crawl depth from base URL (1-5, default 1)",
          })
        ),
        limit: Type.Optional(
          Type.Number({
            description: "Maximum total pages to crawl (default 50)",
          })
        ),
        select_paths: Type.Optional(
          Type.Array(Type.String(), {
            description: "Only crawl URLs matching these regex patterns",
          })
        ),
        exclude_paths: Type.Optional(
          Type.Array(Type.String(), {
            description: "Skip URLs matching these regex patterns",
          })
        ),
        extract_depth: Type.Optional(
          Type.Union([Type.Literal("basic"), Type.Literal("advanced")])
        ),
        include_images: Type.Optional(Type.Boolean()),
      }),
      async execute(_toolCallId, params, signal, onUpdate) {
        const client = getClient();
        onUpdate?.({
          content: [{ type: "text", text: `Crawling ${params.url}...` }],
        });

        const response = await client.crawl(
          {
            url: params.url,
            instructions: params.instructions,
            max_depth: params.max_depth,
            limit: params.limit,
            select_paths: params.select_paths,
            exclude_paths: params.exclude_paths,
            extract_depth: params.extract_depth,
            include_images: params.include_images,
            include_usage: true,
          },
          signal
        );

        const text = formatCrawlResults(response);

        return {
          content: [{ type: "text", text }],
          details: {
            baseUrl: response.base_url,
            pageCount: response.results.length,
            responseTime: response.response_time,
            credits: response.usage?.credits,
          },
        };
      },
    })
  );

  // ── 4. tavily_map ─────────────────────────────────────
  pi.registerTool(
    defineTool({
      name: "tavily_map",
      label: "Tavily Map",
      description:
        "Discover all URLs on a website by traversing its link graph. " +
        "Returns a list of discovered URLs without extracting content. " +
        "Best for understanding a website's structure before deciding which pages to extract.",
      promptSnippet: "Discover and list all URLs/pages on a website",
      promptGuidelines: [
        "Use tavily_map to quickly discover the URLs on a website in a simple list format.",
        "Use tavily_map when you just need a raw list of URLs without extra metadata.",
        "Use tavily_map with instructions to focus URL discovery on specific topics.",
        "Use tavily_map with select_paths to only discover URLs matching certain patterns.",
        "Use tavily_map as a first step, then use tavily_extract to read specific pages discovered by the map.",
        "Use tavily_crawl instead when you need both URL discovery AND content extraction in one call.",
        "Check the tool-routing skill when deciding between map tools.",
      ],
      parameters: Type.Object({
        url: Type.String({ description: "The root URL to start mapping from" }),
        instructions: Type.Optional(
          Type.String({
            description: "Natural language instructions to guide URL discovery",
          })
        ),
        max_depth: Type.Optional(
          Type.Number({
            description: "Maximum traversal depth (1-5, default 1)",
          })
        ),
        limit: Type.Optional(
          Type.Number({
            description: "Maximum total URLs to discover (default 50)",
          })
        ),
        select_paths: Type.Optional(
          Type.Array(Type.String(), {
            description: "Only discover URLs matching these regex patterns",
          })
        ),
        exclude_paths: Type.Optional(
          Type.Array(Type.String(), {
            description: "Skip URLs matching these regex patterns",
          })
        ),
      }),
      async execute(_toolCallId, params, signal, onUpdate) {
        const client = getClient();
        onUpdate?.({
          content: [{ type: "text", text: `Mapping ${params.url}...` }],
        });

        const response = await client.map(
          {
            url: params.url,
            instructions: params.instructions,
            max_depth: params.max_depth,
            limit: params.limit,
            select_paths: params.select_paths,
            exclude_paths: params.exclude_paths,
            include_usage: true,
          },
          signal
        );

        const text = formatMapResults(response);

        return {
          content: [{ type: "text", text }],
          details: {
            baseUrl: response.base_url,
            urlCount: response.results.length,
            responseTime: response.response_time,
            credits: response.usage?.credits,
          },
        };
      },
    })
  );

  // ── 5. tavily_research ────────────────────────────────
  pi.registerTool(
    defineTool({
      name: "tavily_research",
      label: "Tavily Research",
      description:
        "Conduct deep, multi-source research on a topic. The research agent performs multiple " +
        "searches, analyzes sources, and generates a comprehensive report with citations. " +
        "Best for complex topics requiring synthesis across many sources. " +
        "Note: This is an asynchronous operation that may take 1-10 minutes.",
      promptSnippet: "Conduct deep multi-source research and generate a comprehensive report",
      promptGuidelines: [
        "Use tavily_research for complex, open-ended research questions that require synthesizing information from many sources.",
        "Use tavily_research when the user asks for a comprehensive report, analysis, or deep dive on a topic.",
        "Use tavily_research with model=pro for complex, multi-angle topics; use model=mini for focused, narrow questions.",
        "Use tavily_research with citation_format to control citation style (numbered, mla, apa, chicago).",
        "Use tavily_search instead for simple, quick lookups that don't require multi-source synthesis.",
        "Warn users that tavily_research may take several minutes to complete due to its thorough multi-step process.",
        "Consider using tavily_research with model=mini first for efficiency; upgrade to pro only if the topic requires deeper analysis.",
      ],
      parameters: Type.Object({
        input: Type.String({ description: "The research question or topic to investigate" }),
        model: Type.Optional(
          Type.Union([
            Type.Literal("mini"),
            Type.Literal("pro"),
            Type.Literal("auto"),
          ])
        ),
        citation_format: Type.Optional(
          Type.Union([
            Type.Literal("numbered"),
            Type.Literal("mla"),
            Type.Literal("apa"),
            Type.Literal("chicago"),
          ])
        ),
      }),
      async execute(_toolCallId, params, signal, onUpdate) {
        const client = getClient();
        onUpdate?.({
          content: [
            {
              type: "text",
              text: `Starting deep research on: "${params.input}"\n\nThis may take several minutes. Polling for results...`,
            },
          ],
        });

        const result = await client.researchAndWait(
          {
            input: params.input,
            model: params.model ?? "auto",
            citation_format: params.citation_format,
          },
          signal,
          (progress) => {
            onUpdate?.({ content: [{ type: "text", text: progress }] });
          }
        );

        const text = formatResearchResults(result);

        return {
          content: [{ type: "text", text }],
          details: {
            requestId: result.request_id,
            sourceCount: result.sources.length,
            responseTime: result.response_time,
            hasStructuredOutput: typeof result.content !== "string",
          },
        };
      },
    })
  );

  // ── 6. tavily_usage ───────────────────────────────────
  pi.registerTool(
    defineTool({
      name: "tavily_usage",
      label: "Tavily Usage",
      description:
        "Check Tavily API credit usage and limits for the current API key. " +
        "Returns credit consumption by endpoint type, plan details, and pay-as-you-go status.",
      promptSnippet: "Check Tavily API credit usage and rate limits",
      promptGuidelines: [
        "Use tavily_usage to check remaining API credits before or after making multiple Tavily API calls.",
        "Use tavily_usage when the user asks about their API usage, limits, or quota status.",
        "Use tavily_usage proactively after heavy usage of Tavily tools to inform the user about remaining capacity.",
      ],
      parameters: Type.Object({}),
      async execute(_toolCallId, _params, signal) {
        const client = getClient();
        const response = await client.usage(signal);
        const text = formatUsageResults(response);

        return {
          content: [{ type: "text", text }],
          details: {
            totalUsage: response.key.usage,
            limit: response.key.limit,
            plan: response.account?.current_plan,
            planUsage: response.account?.plan_usage,
            planLimit: response.account?.plan_limit,
          },
        };
      },
    })
  );
}
