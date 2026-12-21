import { openai } from "@ai-sdk/openai";
import { convertToModelMessages, streamText, type UIMessage } from "ai";
import { neon } from '@neondatabase/serverless';

export async function POST(req: Request) {
  const sql = neon(process.env.DATABASE_URL!);
  const { messages }: { messages: UIMessage[] } = await req.json();
  const lastMessage = messages[messages.length - 1];
  const userMessage = lastMessage.parts
    .map((part) => (part.type === "text" ? part.text : ""))
    .join("");

  const result = streamText({
    model: openai("gpt-5.6-sol"),
    instructions:
      "You are a helpful assistant created by Neon.tech and Aceternity. Your job is to answer questions asked by the user in a polite and respectful manner. Always answer in markdown.",
    messages: await convertToModelMessages(messages),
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
