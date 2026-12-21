import { openai } from "@ai-sdk/openai";
import { streamText } from "ai";
import { neon } from '@neondatabase/serverless';

type ChatMessage = { role: "user" | "assistant"; content: string };

// Only text reaches the model. File parts and provider references in a
// client-sent message would make the server fetch URLs or read files with
// its OpenAI key.
function textMessages(body: unknown): ChatMessage[] | null {
  if (typeof body !== "object" || body === null || !("messages" in body)) {
    return null;
  }
  const { messages } = body;
  if (!Array.isArray(messages)) return null;
  const chat: ChatMessage[] = [];
  let last: ChatMessage | undefined;
  for (const message of messages) {
    if (typeof message !== "object" || message === null) return null;
    const { role, parts } = message;
    if ((role !== "user" && role !== "assistant") || !Array.isArray(parts)) {
      return null;
    }
    const content = parts
      .map((part) =>
        part?.type === "text" && typeof part.text === "string" ? part.text : ""
      )
      .join("");
    last = { role, content };
    if (content) chat.push(last);
  }
  return last?.role === "user" && last.content.trim() ? chat : null;
}

export async function POST(req: Request) {
  const messages = textMessages(await req.json().catch(() => null));
  if (!messages) {
    return Response.json(
      { error: "Expected a messages array that ends with a user message." },
      { status: 400 }
    );
  }
  const userMessage = messages[messages.length - 1].content;
  const sql = neon(process.env.DATABASE_URL!);

  const result = streamText({
    model: openai("gpt-5.6-sol"),
    instructions:
      "You are a helpful assistant created by Neon.tech and Aceternity. Your job is to answer questions asked by the user in a polite and respectful manner. Always answer in markdown.",
    messages,
    onEnd: async ({ text }) => {
      try {
        await sql`
          INSERT INTO chat_history (
            user_message,
            assistant_message,
            created_at
          ) VALUES (
            ${userMessage},
            ${text},
            NOW()
          )
        `;
      } catch (error) {
        console.error('Error saving to database:', error);
      }
    }
  });

  return result.toUIMessageStreamResponse();
}
