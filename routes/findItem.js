// "Find another" for one grocery item: re-runs the search, skipping items the
// user has already seen, or with a new search phrase.
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { evaluateItem, validateFindRequest } from "../services/pipeline.js";

export const findItemRouter = Router();

const findLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, limit: 60, standardHeaders: "draft-8", legacyHeaders: false,
  message: { error: "Too many searches this hour. Please try again later." },
});

findItemRouter.post("/api/find-item", findLimiter, async (req, res) => {
  const { error, value } = validateFindRequest(req.body);
  if (error) return res.status(400).json({ error });
  try {
    const result = await evaluateItem(value.item, value.prefs, { query: value.query, excludeIds: value.excludeIds });
    res.json(result);
  } catch (err) {
    console.error("[find-item]", err.message);
    res.status(502).json({ error: "Could not search for this item. Please try again." });
  }
});
