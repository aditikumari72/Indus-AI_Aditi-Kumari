import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "path";
import imageRoutes from "./routes/imageRoutes";

// Load env variables
dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// =====================
// SECURITY & MIDDLEWARE
// =====================
app.disable("x-powered-by");

const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:3000,https://indusagent.vercel.app")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin) || allowedOrigins.includes("*")) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  credentials: true,
}));

// Lightweight IP sliding-window rate limiter (60 req/min on AI routes)
const rateMap = new Map<string, number[]>();
app.use(["/api/chat", "/generate-image"], (req: Request, res: Response, next: NextFunction) => {
  const ip = (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || req.ip || "unknown";
  const now = Date.now();
  const windowMs = 60_000;
  const maxReqs = 60;
  const hits = (rateMap.get(ip) || []).filter((t) => t > now - windowMs);
  if (hits.length >= maxReqs) {
    res.status(429).json({ error: "Rate limit exceeded (60 requests/min). Please slow down." });
    return;
  }
  hits.push(now);
  rateMap.set(ip, hits);
  next();
});

app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

// =====================
// STATIC FILES
// =====================
app.use("/images", express.static(path.join(__dirname, "../public/images")));

// =====================
// ROOT ROUTE
// =====================
app.get("/", (req: Request, res: Response) => {
  res.send("🚀 IndusAI Backend is Live!");
});

// =====================
// ROUTES
// =====================
app.use("/", imageRoutes);

// =====================
// HEALTH CHECK
// =====================
app.get("/api/health", (req: Request, res: Response) => {
  res.json({
    status: "ok",
    message: "IndusAI Backend is running",
    timestamp: new Date(),
  });
});

// =====================
// AI CHAT ENDPOINT (OPENROUTER)
// =====================
app.post("/api/chat", async (req: Request, res: Response) => {
    const { message, images, history } = req.body;

    if (!message && (!images || images.length === 0) && (!history || history.length === 0)) {
      return res.status(400).json({ error: "Message, images or history is required" });
    }

    const lowerMsg = (message || "").toLowerCase().trim();

    // ─── LOCAL IDENTITY OVERRIDE ───
    if (lowerMsg === 'who are you' || lowerMsg === 'who are you?' || lowerMsg === 'tell me about yourself') {
        return res.json({
            role: "assistant",
            content: "I am IndusAI, a premium AI assistant built to help you with everything from coding and research to creative writing. How can I help you today?"
        });
    }

    if (/^(hi+|hel+o+|hey+|hii+ya|hola|namaste|namaskar|salam|assalamu? ?alaikum|good (morning|afternoon|evening)|yo|sup)[\s!.?]*$/i.test(lowerMsg)) {
        return res.json({
            role: "assistant",
            content: "Hello! 👋 How can I help you today?"
        });
    }

    if (/(who made you|who developed you|who created you|who built you|who is your (developer|creator|owner)|your developer|kisne banaya|kisne develop|tumhe kisne|aapko kisne|creator)/i.test(lowerMsg)) {
        return res.json({
            role: "assistant",
            content: "I am IndusAI, an autonomous multi-agent AI platform built to help you think, plan, research, and execute tasks."
        });
    }

    try {
        const apiKey = process.env.OPENROUTER_API_KEY?.trim();

        if (!apiKey) {
            console.error("❌ OPENROUTER_API_KEY is not defined");
            return res.status(500).json({ 
                role: "assistant", 
                content: "❌ Configuration Error: OPENROUTER_API_KEY is missing." 
            });
        }

        let messages: any[] = [
            { 
                role: "system", 
                content: "You are IndusAI, a helpful, creative and professional AI assistant." 
            }
        ];

        // Add history if provided
        if (history && Array.isArray(history)) {
            // Only take the last 10 messages to keep context window manageable
            const limitedHistory = history.slice(-10).map((msg: any) => {
                // Never forward massive base64 image payloads from prior generated images as text
                const safeText = typeof msg.content === "string" && msg.content.startsWith("[IMAGE]")
                    ? "[Generated an image for the user]"
                    : (msg.content || "");
                if (msg.images && Array.isArray(msg.images) && msg.images.length > 0) {
                    const content = [{ type: "text", text: safeText }];
                    msg.images.forEach((imgUrl: string) => {
                        content.push({ type: "image_url", image_url: { url: imgUrl } } as any);
                    });
                    return { role: msg.role, content };
                } else if (msg.image) {
                    return {
                        role: msg.role,
                        content: [
                            { type: "text", text: safeText },
                            { type: "image_url", image_url: { url: msg.image } }
                        ]
                    };
                }
                return { role: msg.role, content: safeText };
            }).filter((m: any) => typeof m.content !== "string" || m.content.trim().length > 0);
            messages = [...messages, ...limitedHistory];
        }

        // Add current message
        if (images && Array.isArray(images) && images.length > 0) {
            const content = [{ type: "text", text: message || "Analyze these images" }];
            images.forEach((imgUrl: string) => {
                content.push({ type: "image_url", image_url: { url: imgUrl } } as any);
            });
            messages.push({ role: "user", content });
        } else if (message) {
            messages.push({ role: "user", content: message });
        }

    const chatModels = [
      process.env.CHAT_MODEL?.trim(),
      "nvidia/nemotron-3.5-super-vl:free",
      "nvidia/nemotron-3.5-lightning:free",
      "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
      "openrouter/free",
    ].filter((m, i, arr): m is string => Boolean(m) && arr.indexOf(m) === i);

    let reply = "";
    let lastStatus = 502;
    let lastErrorMsg = "All AI providers failed to respond.";

    for (const model of chatModels) {
      try {
        console.log(`Sending request to OpenRouter with model: ${model}`);
        const payload: Record<string, any> = {
          model,
          messages,
        };
        if (model !== "openrouter/free" && !model.includes("flint")) {
          payload.reasoning = { enabled: false };
        }

        const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${apiKey}`,
            "HTTP-Referer": "https://indusgpt.vercel.app",
            "X-Title": "IndusAI",
            "Content-Type": "application/json"
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(30_000),
        });

        const data: any = await response.json().catch(() => ({}));

        if (response.status === 401 || response.status === 403) {
          return res.status(response.status).json({
            role: "assistant",
            content: `⚠️ OpenRouter Auth Error (${response.status}): ${data?.error?.message || "Check OPENROUTER_API_KEY."}`
          });
        }

        if (!response.ok || data?.error) {
          lastStatus = response.status || 502;
          lastErrorMsg = data?.error?.message || `HTTP ${response.status}`;
          console.warn(`Model ${model} failed (${lastStatus}): ${lastErrorMsg}`);
          continue;
        }

        const content = data?.choices?.[0]?.message?.content;
        if (typeof content === "string" && content.trim()) {
          reply = content;
          break;
        }

        lastErrorMsg = "Empty response from model";
        console.warn(`Model ${model} returned empty content, trying fallback...`);
      } catch (err: any) {
        lastStatus = 504;
        lastErrorMsg = err?.name === "TimeoutError" ? "Request timed out" : (err?.message || "Network error");
        console.warn(`Model ${model} error: ${lastErrorMsg}`);
      }
    }

    if (!reply) {
      const isQuota = lastStatus === 429 || lastStatus === 402 || /limit|quota|credit|free-models-per-day/i.test(lastErrorMsg);
      return res.status(lastStatus >= 400 ? lastStatus : 502).json({
        role: "assistant",
        content: isQuota
          ? `⚠️ API Limit Reached (${lastStatus}): ${lastErrorMsg}. Free daily requests or credits may be exhausted — check the quota badge on your dashboard.`
          : `⚠️ OpenRouter Error (${lastStatus}): ${lastErrorMsg}`
      });
    }

    res.json({
      role: "assistant",
      content: reply,
    });

  } catch (error: any) {
    console.error("🔥 Server Error:", error);
    res.status(500).json({
      role: "assistant",
      content: `⚠️ Server Error: ${error.message || "Failed to process request"}`
    });
  }
});

// =====================
// ERROR HANDLER
// =====================
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  console.error("🔥 Global Error:", err.message);
  res.status(err.status || 500).json({ 
    error: err.message || "Internal server error",
    details: process.env.NODE_ENV === "development" ? err.stack : undefined
  });
});

// =====================
// 404 HANDLER
// =====================
app.use((req: Request, res: Response) => {
  res.status(404).json({
    error: "Route not found",
    path: req.originalUrl,
  });
});

// =====================
// START SERVER (local only; Vercel runs the exported Express app as serverless)
// =====================
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`🚀 IndusAI Backend running on port ${PORT}`);
    console.log(`🌍 Environment: ${process.env.NODE_ENV || "development"}`);
  });
}

export default app;