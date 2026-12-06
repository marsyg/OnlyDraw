import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createNvidiaChatCompletion } from '@/agent/llm/nvidia';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const RequestSchema = z.object({
  imageDataUrl: z
    .string()
    .min(32)
    .max(6_000_000)
    .refine((val) => val.startsWith('data:image/'), {
      message: 'imageDataUrl must be a valid image data URL',
    }),
});

const OCR_SYSTEM_PROMPT =
  'You are a handwriting transcription assistant. Read the handwritten text in the image (written with a mouse or trackpad, so letters may be slightly shaky). Return ONLY valid JSON in the exact format {"text": "..."} preserving natural line breaks and bullet points if present. Do not explain or add extra words. If nothing readable is present, return {"text": ""}.';

function parseTranscribedText(rawContent: string): string {
  let cleaned = rawContent
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim();

  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }

  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start !== -1 && end > start) {
    try {
      const parsed = JSON.parse(cleaned.slice(start, end + 1)) as { text?: unknown };
      if (typeof parsed.text === 'string') {
        return parsed.text.trim();
      }
    } catch {
      // Fall through to plain text fallback
    }
  }

  return cleaned.replace(/^"|"$/g, '').trim();
}

export async function POST(request: Request) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
  }

  const parsed = RequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid handwriting image payload' },
      { status: 400 }
    );
  }

  const { imageDataUrl } = parsed.data;
  const nvidiaKey = process.env.NVIDIA_API_KEY?.trim();
  const openrouterKey = process.env.OPENROUTER_API_KEY?.trim();

  if (!nvidiaKey && !openrouterKey) {
    return NextResponse.json(
      { error: 'No Vision LLM API key configured (set NVIDIA_API_KEY or OPENROUTER_API_KEY).' },
      { status: 503 }
    );
  }

  const errors: string[] = [];

  if (nvidiaKey) {
    try {
      const response = await createNvidiaChatCompletion({
        messages: [
          { role: 'system', content: OCR_SYSTEM_PROMPT },
          {
            role: 'user',
            content: [
              { type: 'text', text: 'Transcribe this handwritten note cleanly.' },
              { type: 'image_url', image_url: { url: imageDataUrl } },
            ],
          },
        ],
        temperature: 0.1,
        max_tokens: 1024,
        enableThinking: false,
      });

      const payload = (await response.json()) as {
        choices?: { message?: { content?: string } }[];
      };
      const content = payload.choices?.[0]?.message?.content;
      if (content) {
        return NextResponse.json({
          ok: true,
          text: parseTranscribedText(content),
          provider: 'nvidia',
        });
      }
      errors.push('nvidia returned empty response');
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }
  }

  if (openrouterKey) {
    try {
      const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${openrouterKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'http://localhost:3000',
          'X-Title': 'OnlyDraw Handwriting OCR',
        },
        body: JSON.stringify({
          model: process.env.OPENROUTER_VISION_MODEL || process.env.OPENROUTER_MODEL || 'nvidia/nemotron-3-ultra-550b-a55b:free',
          temperature: 0.1,
          messages: [
            { role: 'system', content: OCR_SYSTEM_PROMPT },
            {
              role: 'user',
              content: [
                { type: 'text', text: 'Transcribe this handwritten note cleanly.' },
                { type: 'image_url', image_url: { url: imageDataUrl } },
              ],
            },
          ],
        }),
      });

      if (response.ok) {
        const payload = (await response.json()) as {
          choices?: { message?: { content?: string } }[];
        };
        const content = payload.choices?.[0]?.message?.content;
        if (content) {
          return NextResponse.json({
            ok: true,
            text: parseTranscribedText(content),
            provider: 'openrouter',
          });
        }
        errors.push('openrouter returned empty response');
      } else {
        const detail = await response.text().catch(() => '');
        errors.push(`openrouter HTTP ${response.status}: ${detail.slice(0, 120)}`);
      }
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }
  }

  return NextResponse.json(
    { error: `Handwriting transcription failed: ${errors.join('; ')}` },
    { status: 502 }
  );
}
