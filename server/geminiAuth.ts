import { execFileSync } from "child_process";
import { GoogleGenAI } from "@google/genai";

let detectedGcpProject: string | null | undefined;

export function resolveGcpProject(): string | null {
  if (detectedGcpProject !== undefined) return detectedGcpProject;
  const envProj =
    process.env.GOOGLE_CLOUD_PROJECT ||
    process.env.GCLOUD_PROJECT ||
    process.env.GCP_PROJECT;
  if (envProj && envProj.trim()) {
    detectedGcpProject = envProj.trim();
    return detectedGcpProject;
  }
  try {
    const out = execFileSync("gcloud", ["config", "get-value", "project"], {
      encoding: "utf8",
      timeout: 2500,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    detectedGcpProject = out && out !== "(unset)" ? out : null;
  } catch {
    detectedGcpProject = null;
  }
  return detectedGcpProject;
}

export function createUnifiedGeminiClient(): {
  client: GoogleGenAI;
  isVertex: boolean;
} {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (apiKey && apiKey !== "MY_GEMINI_API_KEY") {
    return {
      client: new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build",
          },
        },
      }),
      isVertex: false,
    };
  }

  const project = resolveGcpProject();
  if (project) {
    const location = (process.env.GOOGLE_CLOUD_LOCATION || "global").trim();
    return {
      client: new GoogleGenAI({
        vertexai: true,
        project,
        location,
      }),
      isVertex: true,
    };
  }

  throw new Error(
    "Gemini credentials are not configured. Set GEMINI_API_KEY or configure GOOGLE_CLOUD_PROJECT for Vertex AI."
  );
}
