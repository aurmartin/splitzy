import express, { type ErrorRequestHandler, type Request, type RequestHandler } from "express";
import { createClient } from "@supabase/supabase-js";
import morgan from "morgan";
import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { invitationPage } from "./invitation-page.js";
import { privacyPage } from "./privacy-page.js";
import { takeScan } from "./scan-limit.js";

const bind_ip = process.env.SERVER_BIND_IP;
if (!bind_ip) throw new Error("SERVER_BIND_IP is not set");

const bind_port = parseInt(process.env.SERVER_BIND_PORT || "");
if (!bind_port) throw new Error("SERVER_BIND_PORT is not set");

const SUPABASE_URL = process.env.SUPABASE_URL;
if (!SUPABASE_URL) throw new Error("SUPABASE_URL is not set");

const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;
if (!SUPABASE_ANON_KEY) throw new Error("SUPABASE_ANON_KEY is not set");

const GOOGLE_GEN_AI_API_KEY = process.env.GOOGLE_GEN_AI_API_KEY;
if (!GOOGLE_GEN_AI_API_KEY) throw new Error("GOOGLE_GEN_AI_API_KEY is not set");

const ai = new GoogleGenAI({ apiKey: GOOGLE_GEN_AI_API_KEY });

const receiptSchema: Schema = {
  description: "List of items on the receipt.",
  type: Type.OBJECT,
  properties: {
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          description: {
            type: Type.STRING,
            description: "Description of the item",
            nullable: false,
          },
          humanReadableDescription: {
            type: Type.STRING,
            description: "Human readable description of the item",
            nullable: false,
          },
          price: {
            type: Type.NUMBER,
            description: "Price of the item",
            nullable: false,
          },
        },
        required: ["description", "price", "humanReadableDescription"],
      },
    },
    currency: {
      type: Type.STRING,
      description: "Currency of the receipt (e.g. EUR, USD, GBP, etc.)",
      nullable: false,
    },
    date: {
      type: Type.STRING,
      description: "Date of the receipt, in the format YYYY-MM-DD.",
      nullable: false,
    },
    title: {
      type: Type.STRING,
      description: "Title of the expense (e.g. 'Dinner at the restaurant', 'Achats sur Amazon', 'Courses Carrefour')",
      nullable: false,
    },
  },
  required: ["items", "currency", "date", "title"],
};

const OUTPUT_LANGUAGES: Record<string, string> = { en: "English", fr: "French" };

const parseReceipt = async (receiptBase64: string, language: string) => {
  const prompt = `Parse this receipt. Returns the list of items with its price and description. Also add a human readable description of the item, the title of the expense, the date of the expense and the currency of the receipt. The output should be in ${language}.`;

  const response = await ai.models.generateContent({
    model: "gemini-3.5-flash-lite",
    contents: [prompt, { inlineData: { data: receiptBase64, mimeType: "image/jpeg" } }],
    config: {
      responseMimeType: "application/json",
      responseSchema: receiptSchema,
    },
  });

  if (!response.text) {
    throw new Error("Gemini returned no text");
  }

  return JSON.parse(response.text);
};

const app = express();

app.use(morgan("tiny"));

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const pageLanguage = (req: Pick<Request, "acceptsLanguages">) =>
  req.acceptsLanguages("en", "fr") === "fr" ? "fr" : "en";

const createInvitationPageHandler = (
  scheme: string,
  installUrls: { ios?: string; android?: string } = {},
): RequestHandler<{ groupId: string }> => {
  return (req, res, next) => {
    const { groupId } = req.params;

    // The page contains the id as is: anything else than a UUID could inject HTML.
    if (!UUID.test(groupId)) {
      next();
      return;
    }

    const userAgent = req.get("User-Agent") ?? "";
    const isAndroid = /Android/i.test(userAgent);
    const isIos = /iPhone|iPad/i.test(userAgent);

    res.vary("Accept-Language, User-Agent").send(
      invitationPage({
        language: pageLanguage(req),
        openUrl: `${scheme}://protected/groups/${groupId}/import`,
        iosInstallUrl: isAndroid ? undefined : installUrls.ios,
        androidInstallUrl: isIos ? undefined : installUrls.android,
      }),
    );
  };
};

app.get("/dev/groups/:groupId/import", createInvitationPageHandler("splitzy-dev"));
app.get("/preview/groups/:groupId/import", createInvitationPageHandler("splitzy-preview"));
app.get(
  "/groups/:groupId/import",
  createInvitationPageHandler("splitzy", {
    ios: process.env.IOS_INSTALL_URL,
    android: process.env.ANDROID_INSTALL_URL,
  }),
);

app.get("/privacy", (req, res) => {
  res.vary("Accept-Language").send(privacyPage(pageLanguage(req)));
});

const authClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const accessTokenFrom = (authorization: string | undefined) => authorization?.match(/^Bearer (\S+)$/i)?.[1];

const requireUser: RequestHandler = async (req, res, next) => {
  const accessToken = accessTokenFrom(req.headers.authorization);

  if (!accessToken) {
    res.status(401).send("Unauthorized");
    return;
  }

  const { data, error } = await authClient.auth.getUser(accessToken);

  if (error) {
    res.status(401).send("Unauthorized");
    return;
  }

  res.locals.userId = data.user.id;
  next();
};

// Authenticate before reading the body: it can be large.
app.post("/parse-receipt", requireUser, express.json({ limit: "20mb" }), async (req, res) => {
  const file = req.body?.file;

  if (typeof file !== "string" || file.length === 0) {
    res.status(400).json({ error: "Missing receipt image" });
    return;
  }

  const requested = req.body?.language;
  const language = Object.hasOwn(OUTPUT_LANGUAGES, requested) ? OUTPUT_LANGUAGES[requested] : OUTPUT_LANGUAGES.en;

  if (!takeScan(res.locals.userId)) {
    res.status(429).json({ error: "Daily scan limit reached" });
    return;
  }

  const result = await parseReceipt(file, language);

  res.json(result);
});

const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }

  const status = err?.expose && typeof err.status === "number" ? err.status : 500;

  if (status >= 500) {
    console.error(err);
  }

  res.status(status).json({
    error: status >= 500 ? "Internal server error" : err.message,
  });
};

app.use(errorHandler);

// Supabase pauses free-tier projects after 7 days of inactivity.
// Ping the database once a day to keep the project alive.
const SUPABASE_KEEPALIVE_INTERVAL_MS =
  parseInt(process.env.SUPABASE_KEEPALIVE_INTERVAL_MS || "") || 24 * 60 * 60 * 1000;

const supabaseKeepAlive = async () => {
  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    const { error } = await supabase.from("groups").select("id").limit(1);
    if (error) {
      console.error("Supabase keepalive failed:", error.message);
    } else {
      console.log("Supabase keepalive ok");
    }
  } catch (err) {
    console.error("Supabase keepalive failed:", err);
  }
};

app.listen(bind_port, bind_ip, () => {
  console.log(`Server is running on http://${bind_ip}:${bind_port}`);

  supabaseKeepAlive();
  setInterval(supabaseKeepAlive, SUPABASE_KEEPALIVE_INTERVAL_MS);
});
