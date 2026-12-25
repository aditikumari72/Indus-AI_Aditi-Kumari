import { HfInference } from "@huggingface/inference";

/**
 * Service to handle Hugging Face API integration for image generation using the official SDK.
 */
export class HuggingFaceService {
  /**
   * Generates an image based on the provided prompt.
   * Tries Hugging Face Inference first; falls back to Pollinations if HF requires
   * billing/credits or returns a provider error.
   * @param prompt The text description of the image to generate
   * @returns Base64 encoded string of the generated image
   */
  public static async generateImage(prompt: string): Promise<string> {
    const apiKey = process.env.HF_API_KEY?.trim();

    if (apiKey && !apiKey.startsWith("your_")) {
      const hf = new HfInference(apiKey);
      try {
        const blob = (await hf.textToImage({
          model: "stabilityai/stable-diffusion-xl-base-1.0",
          inputs: prompt,
        })) as any;

        const arrayBuffer = await blob.arrayBuffer();
        const base64Image = Buffer.from(arrayBuffer).toString("base64");
        if (base64Image) return base64Image;
      } catch (error: any) {
        console.warn("HF API failed, falling back to Pollinations:", error?.message || error);
      }
    } else {
      console.warn("HF_API_KEY missing/placeholder, using Pollinations fallback");
    }

    // Free zero-config fallback (no billing card required)
    try {
      const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=768&height=768&nologo=true`;
      const res = await fetch(url, { signal: AbortSignal.timeout(45_000) });
      if (!res.ok) {
        throw new Error(`Fallback returned HTTP ${res.status}`);
      }
      const arrayBuffer = await res.arrayBuffer();
      const base64Image = Buffer.from(arrayBuffer).toString("base64");
      if (!base64Image) {
        throw new Error("Fallback image conversion to base64 failed.");
      }
      return base64Image;
    } catch (fallbackError: any) {
      console.error("Image generation fallback error:", fallbackError);
      throw new Error(`Image Generation Error: ${fallbackError?.message || "All providers failed"}`);
    }
  }
}
