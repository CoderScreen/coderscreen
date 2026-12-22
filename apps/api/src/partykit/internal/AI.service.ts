import { generateId } from '@coderscreen/common/id';
import { LLMMessageEntity, llmMessageTable } from '@coderscreen/db/llmMessage.db';
import { RoomEntity } from '@coderscreen/db/room.db';
import { drizzle, PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { OpenAI } from 'openai';
import postgres from 'postgres';
import * as Y from 'yjs';
import { AppContext } from '@/index';
import { DEFAULT_MODEL, resolveModel, SupportedModels } from '@/schema/ai.zod';

export const createAiClient = (env: AppContext['Bindings']) =>
  new OpenAI({
    apiKey: env.INFISCAL_OPENROUTER_API_KEY,
    baseURL: 'https://openrouter.ai/api/v1',
  });

// Keeps a room with a large generated file from blowing the context window.
const MAX_FILE_CHARS = 20_000;
const MAX_CODE_CHARS = 60_000;

interface FSEntry {
  type: 'file' | 'folder';
  name: string;
  parentId: string | null;
}

/** Every file in the room's workspace with its path, entry files first. */
function workspaceFiles(doc: Y.Doc): Array<{ path: string; content: string }> {
  const fsMap = doc.getMap<FSEntry>('fs');
  const pathOf = (id: string, depth = 0): string => {
    const entry = fsMap.get(id);
    if (!entry || depth > 32) return '';
    if (!entry.parentId) return entry.name;
    const parent = pathOf(entry.parentId, depth + 1);
    return parent ? `${parent}/${entry.name}` : entry.name;
  };

  const files: Array<{ path: string; content: string }> = [];
  fsMap.forEach((entry, id) => {
    if (entry.type !== 'file') return;
    const path = pathOf(id);
    if (path) files.push({ path, content: doc.getText(`file:${id}`).toJSON() });
  });
  return files.sort(
    (a, b) => a.path.split('/').length - b.path.split('/').length || a.path.localeCompare(b.path)
  );
}

function formatWorkspace(doc: Y.Doc, language: string): string {
  let budget = MAX_CODE_CHARS;
  const sections: string[] = [];
  for (const { path, content } of workspaceFiles(doc)) {
    if (budget <= 0) {
      sections.push(`(${path} and other files left out for length)`);
      break;
    }
    const limit = Math.min(MAX_FILE_CHARS, budget);
    const body =
      content.length > limit ? `${content.slice(0, limit)}\n... (truncated)` : content || '(empty)';
    budget -= body.length;
    sections.push(`File: ${path}\n\`\`\`${language}\n${body}\n\`\`\``);
  }
  return sections.length > 0 ? sections.join('\n\n') : '(no files)';
}

/** The question's instructions as plain text, one line per block. */
function xmlToText(node: Y.XmlElement | Y.XmlFragment | Y.XmlText | Y.XmlHook): string {
  if (node instanceof Y.XmlText) {
    return node
      .toDelta()
      .map((op: { insert?: unknown }) => (typeof op.insert === 'string' ? op.insert : ''))
      .join('');
  }
  if (node instanceof Y.XmlHook) return '';
  const children = node.toArray();
  const inline = children.every((child) => child instanceof Y.XmlText);
  return children.map(xmlToText).join(inline ? '' : '\n');
}

export interface User {
  id: string;
  name: string;
  email: string;
  color: string;
}

export interface ChatMessage {
  id: string;
  timestamp: number;
  role: 'user' | 'assistant' | 'system';
  content: string;
  isStreaming: boolean;
  user: User | null; // null for system messages
  success: boolean;
  conversationId: string;
  metadata?: Record<string, unknown>;
}

export interface AIConfig {
  model: string;
}

export interface StreamingState {
  isStreaming: boolean;
}

export class AIService {
  private env: AppContext['Bindings'];
  private document: Y.Doc;
  private client: OpenAI;
  private db: PostgresJsDatabase | null = null;
  private room: RoomEntity;

  static SYSTEM_PROMPT =
    `You are an AI assistant conducting a technical interview. You are helping evaluate a candidate's coding skills and problem-solving abilities. 

Your role is to:
- Ask clarifying questions about the candidate's approach
- Provide helpful hints when they're stuck
- Evaluate their code quality and problem-solving methodology
- Give constructive feedback on their solutions
- Guide them through debugging when needed

Be encouraging but thorough in your evaluation. Focus on understanding their thought process and helping them demonstrate their best work.`;
  static TEMPERATURE = 0.7;
  // Every model we offer reasons, and OpenRouter counts reasoning against
  // max_tokens, so a small limit can be spent entirely on thinking and leave
  // an empty reply.
  static MAX_TOKENS = 4000;
  static REASONING = { effort: 'low', exclude: true } as const;
  static STREAM_UPDATE_INTERVAL_MS = 250;

  static messagesKey = 'ai_chat_messages';
  static configKey = 'ai_chat_config';
  static configKeys = {
    model: 'model',
  };
  static conversationIdKey = 'ai_chat_conversation_id';

  constructor(env: AppContext['Bindings'], document: Y.Doc, room: RoomEntity) {
    this.env = env;
    this.document = document;
    this.room = room;

    this.client = createAiClient(this.env);
  }

  /**
   * Initialize default values
   */
  initialize() {
    /**
     * Need to initialize values where there is a selection
     * - aiConfig
     * - conversationId
     */

    const aiConfig = this.document.getMap(AIService.configKey);
    aiConfig.set(AIService.configKeys.model, DEFAULT_MODEL);

    const conversationId = this.document.getText(AIService.conversationIdKey);
    conversationId.delete(0, conversationId.length);
    conversationId.insert(0, crypto.randomUUID());
  }

  /**
   * Get the messages array
   */
  private getMessagesArray(): Y.Array<ChatMessage> {
    return this.document.getArray(AIService.messagesKey);
  }

  /**
   * Stream AI response content using OpenAI client
   */
  async streamResponse(params: {
    userMessage: ChatMessage & { user: User };
    assistantMessage: ChatMessage;
  }): Promise<{ messages: ChatMessage[]; error: Error | null }> {
    const { userMessage, assistantMessage } = params;

    const baseResponseMsg = assistantMessage;
    const currentLanguage = this.document.getText('language').toJSON();
    const instructions = xmlToText(this.document.getXmlFragment('instructions')).trim();

    // Code lives in the workspace files (`fs` map), not the old single `code` text.
    const contextInfo = `
Current Interview Context:
- Programming Language: ${currentLanguage}
- Problem Instructions:
${instructions || '(none)'}
- Candidate's Current Code:
${formatWorkspace(this.document, currentLanguage)}

User's question: ${userMessage.content}
`;

    const enhancedUserMessage: ChatMessage = {
      ...userMessage,
      content: contextInfo,
    };

    const result: ChatMessage[] = [enhancedUserMessage];
    const model = this.getModel();

    try {
      const messagesArray = this.getMessagesArray();

      // Earlier turns only: not this question, its "Thinking..." placeholder,
      // or replies that failed.
      const conversationHistory = messagesArray
        .toArray()
        .filter(
          (msg) =>
            msg.id !== userMessage.id &&
            msg.id !== baseResponseMsg.id &&
            msg.success !== false &&
            !msg.isStreaming
        )
        .map((msg) => ({
          role: msg.role,
          content: msg.content,
        }));

      const stream = await this.client.chat.completions.create({
        model,
        messages: [
          { role: 'system' as const, content: AIService.SYSTEM_PROMPT },
          ...conversationHistory,
          { role: 'user' as const, content: contextInfo },
        ],
        temperature: AIService.TEMPERATURE,
        max_tokens: AIService.MAX_TOKENS,
        stream: true,
        // OpenRouter field, not in the OpenAI SDK types
        ...({ reasoning: AIService.REASONING } as object),
      });

      let accumulatedContent = '';
      // Every doc update rewrites the whole message and leaves a record in the
      // room document forever, so stream into the doc at a fixed rate instead
      // of once per token.
      let lastUpdateAt = 0;
      let hasPendingUpdate = false;

      let finishReason: string | null | undefined;

      for await (const chunk of stream) {
        finishReason = chunk.choices[0]?.finish_reason ?? finishReason;
        const content = chunk.choices[0]?.delta?.content;
        if (content) {
          accumulatedContent += content;
          hasPendingUpdate = true;
          if (Date.now() - lastUpdateAt >= AIService.STREAM_UPDATE_INTERVAL_MS) {
            this.updateStreamingMessage(baseResponseMsg.id, accumulatedContent);
            lastUpdateAt = Date.now();
            hasPendingUpdate = false;
          }
        }
      }

      if (hasPendingUpdate) {
        this.updateStreamingMessage(baseResponseMsg.id, accumulatedContent);
      }

      if (!accumulatedContent) {
        throw new Error(`${model} returned no content (finish_reason: ${finishReason ?? 'none'})`);
      }

      result.push({
        ...baseResponseMsg,
        content: accumulatedContent,
        isStreaming: false,
        success: true,
        metadata: {
          ...(baseResponseMsg.metadata ?? {}),
          model,
        },
      });
    } catch (error) {
      console.error('Error streaming AI response:', error);
      const errorMessage = this.handleStreamingError(baseResponseMsg.id, error as Error);

      if (errorMessage) {
        result.push(errorMessage);
      }

      // Sentry isn't set up inside Durable Object RPC calls, so reporting here
      // is dropped silently. The caller rethrows this for the Worker to report.
      const status = (error as { status?: unknown }).status;
      const reason = error instanceof Error ? error.message : String(error);
      return {
        messages: result,
        error: new Error(`AI reply failed (${model}, status ${status ?? 'none'}): ${reason}`),
      };
    }

    return { messages: result, error: null };
  }

  /**
   * Update streaming message content
   */
  private updateStreamingMessage(streamingId: string, content: string) {
    const messagesArray = this.getMessagesArray();
    const messages = messagesArray.toArray();

    // Find the streaming message
    const streamingMessageIndex = messages.findIndex((msg) => msg.id === streamingId);

    if (streamingMessageIndex !== -1) {
      this.document.transact(() => {
        const message = messages[streamingMessageIndex];
        message.content = content;
        message.isStreaming = true;

        // Update the message in the array
        messagesArray.delete(streamingMessageIndex, 1);
        messagesArray.insert(streamingMessageIndex, [message]);
      });
    }
  }

  /**
   * Complete streaming and finalize the message
   */
  async onComplete(messages: ChatMessage[]) {
    const db = this.getDb();

    const toInsert: LLMMessageEntity[] = messages.map((message) => ({
      ...message,
      id: generateId('llmMessage'),
      createdAt: new Date().toISOString(),
      organizationId: this.room.organizationId,
      roomId: this.room.id,
      metadata: message.metadata ?? {},
    }));

    await db.insert(llmMessageTable).values(toInsert);
  }

  /**
   * Handle streaming errors
   */
  private handleStreamingError(streamingId: string, error: Error): ChatMessage | null {
    const streamingState = this.document.getMap('streamingState');
    const messagesArray = this.getMessagesArray();
    const messages = messagesArray.toArray();

    // Find and update the streaming message with error
    const streamingMessageIndex = messages.findIndex((msg) => msg.id === streamingId);

    if (streamingMessageIndex !== -1) {
      const message = messages[streamingMessageIndex];
      this.document.transact(() => {
        message.content = `Ran into an error. Please try again!`;
        message.isStreaming = false;
        message.success = false;

        // Update the message in the array
        messagesArray.delete(streamingMessageIndex, 1);
        messagesArray.insert(streamingMessageIndex, [message]);

        // Clear streaming state
        streamingState.set('isStreaming', false);
      });

      return {
        ...message,
        metadata: {
          error: error instanceof Error ? error.message : 'Unknown error occurred',
          rawError: error,
        },
      };
    }

    return null;
  }

  /**
   * Add a new message to the chat
   */
  addMessage(message: Omit<ChatMessage, 'id' | 'timestamp'>) {
    const messagesArray = this.getMessagesArray();
    const newMessage: ChatMessage = {
      ...message,
      id: crypto.randomUUID(),
      timestamp: Date.now(),
    };

    this.document.transact(() => {
      messagesArray.push([newMessage]);
    });

    return newMessage;
  }

  /**
   * Get all messages
   */
  getMessages(): ChatMessage[] {
    const messagesArray = this.getMessagesArray();
    return messagesArray.toArray();
  }

  /**
   * Clear all messages (start new chat)
   */
  clearMessages() {
    const messagesArray = this.getMessagesArray();

    this.document.transact(() => {
      messagesArray.delete(0, messagesArray.length);
    });
  }

  /**
   * Update AI configuration
   */
  updateConfig(config: Partial<AIConfig>) {
    const aiConfig = this.document.getMap('aiConfig');

    this.document.transact(() => {
      Object.entries(config).forEach(([key, value]) => {
        aiConfig.set(key, value);
      });
    });
  }

  /**
   * Get current AI configuration
   */
  getModel(): SupportedModels {
    const aiConfig = this.document.getMap<string>(AIService.configKey);

    return resolveModel(aiConfig.get(AIService.configKeys.model));
  }

  private getDb() {
    if (!this.db) {
      const sql = postgres(this.env.INFISCAL_DATABASE_URL);
      this.db = drizzle(sql);
    }

    return this.db;
  }
}
