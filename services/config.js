// Central settings. Every secret comes from process.env (Replit Secrets).
export const config = {
  model: process.env.CLAUDE_MODEL || "claude-haiku-5-5",
  hasClaude: Boolean(process.env.ANTHROPIC_API_KEY),
  hasSerpApi: Boolean(process.env.SERPAPI_KEY),
  serpApiKey: process.env.SERPAPI_KEY,
  affiliateId: process.env.WALMART_AFFILIATE_ID || "",
  affiliateAdId: process.env.WALMART_AFFILIATE_AD_ID || "568844",
  affiliateCampaignId: process.env.WALMART_AFFILIATE_CAMPAIGN_ID || "9383",

  // Cost and speed limits
  searchResultsPerItem: 12,      // results kept from each store search (in stock or not)
  candidatesToVet: 4,            // only the top N get ingredient lookups
  maxItemsPerList: 40,
  serpApiConcurrency: 4,         // parallel SerpApi calls
  itemConcurrency: 3,            // grocery items processed in parallel
  vettingTtlDays: 60,
  searchCacheHours: 6,           // stock changes during the day
  storeCacheDays: 30,
};

export const demoMode = () => !config.hasSerpApi;
