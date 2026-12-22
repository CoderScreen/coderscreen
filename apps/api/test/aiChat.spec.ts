import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { AIService, type ChatMessage, type User } from '@/partykit/internal/AI.service';

const user: User = { id: 'u1', name: 'Ada', email: 'ada@example.com', color: '#000' };

function roomDoc() {
  const doc = new Y.Doc();
  doc.getText('language').insert(0, 'python');
  const fs = doc.getMap('fs');
  fs.set('src', { type: 'folder', name: 'src', parentId: null, children: ['util'] });
  fs.set('main', { type: 'file', name: 'main.py', parentId: null });
  fs.set('util', { type: 'file', name: 'util.py', parentId: 'src' });
  doc.getText('file:main').insert(0, 'print(two_sum([1, 2], 3))\n');
  doc.getText('file:util').insert(0, 'def helper():\n    return 1\n');

  const paragraph = new Y.XmlElement('paragraph');
  paragraph.insert(0, [new Y.XmlText('Implement two_sum.')]);
  doc.getXmlFragment('instructions').insert(0, [paragraph]);
  return doc;
}

function turn(doc: Y.Doc, question: string) {
  const userMessage: ChatMessage & { user: User } = {
    id: crypto.randomUUID(),
    timestamp: Date.now(),
    role: 'user',
    content: question,
    isStreaming: false,
    user,
    success: true,
    conversationId: 'c1',
  };
  const assistantMessage: ChatMessage = {
    ...userMessage,
    id: crypto.randomUUID(),
    role: 'assistant',
    content: 'Thinking...',
    isStreaming: true,
    user: null,
  };
  doc.getArray<ChatMessage>(AIService.messagesKey).push([userMessage, assistantMessage]);
  return { userMessage, assistantMessage };
}

function serviceWith(doc: Y.Doc, create: (body: unknown) => unknown) {
  const service = new AIService({ INFISCAL_OPENROUTER_API_KEY: 'test' } as never, doc, {
    id: 'room_1',
    organizationId: 'org_1',
  } as never);
  (service as unknown as { client: unknown }).client = {
    chat: { completions: { create: async (body: unknown) => create(body) } },
  };
  return service;
}

async function* chunks(...parts: string[]) {
  for (const content of parts) yield { choices: [{ delta: { content } }] };
}

describe('AI chat', () => {
  it("sends the candidate's workspace files and readable instructions", async () => {
    const doc = roomDoc();
    let sent: { messages: Array<{ role: string; content: string }> } | undefined;
    const service = serviceWith(doc, (body) => {
      sent = body as typeof sent;
      return chunks('Looks ', 'good.');
    });

    const { messages, error } = await service.streamResponse(turn(doc, 'Is this right?'));

    expect(error).toBeNull();
    const prompt = sent?.messages[sent.messages.length - 1]?.content ?? '';
    expect(prompt).toContain('File: main.py');
    expect(prompt).toContain('print(two_sum([1, 2], 3))');
    expect(prompt).toContain('File: src/util.py');
    expect(prompt).toContain('Implement two_sum.');
    expect(prompt).toContain("User's question: Is this right?");
    expect(messages[messages.length - 1]).toMatchObject({ content: 'Looks good.', success: true });
  });

  it('leaves the placeholder and failed replies out of the history', async () => {
    const doc = roomDoc();
    const first = turn(doc, 'First?');
    const messagesArray = doc.getArray<ChatMessage>(AIService.messagesKey);
    messagesArray.delete(1, 1);
    messagesArray.insert(1, [
      {
        ...first.assistantMessage,
        content: 'Ran into an error.',
        isStreaming: false,
        success: false,
      },
    ]);

    let sent: { messages: Array<{ role: string; content: string }> } | undefined;
    const service = serviceWith(doc, (body) => {
      sent = body as typeof sent;
      return chunks('ok');
    });
    await service.streamResponse(turn(doc, 'Second?'));

    expect(sent?.messages.map((m) => [m.role, m.content.slice(0, 7)])).toEqual([
      ['system', 'You are'],
      ['user', 'First?'],
      ['user', '\nCurren'],
    ]);
  });

  it('returns provider errors to the caller instead of swallowing them', async () => {
    const doc = roomDoc();
    const service = serviceWith(doc, () => {
      throw Object.assign(new Error('User not found.'), { status: 401 });
    });

    const { assistantMessage, ...rest } = turn(doc, 'Hello?');
    const { error } = await service.streamResponse({ assistantMessage, ...rest });

    expect(error?.message).toMatch(/status 401.*User not found/);
    const shown = doc
      .getArray<ChatMessage>(AIService.messagesKey)
      .toArray()
      .find((m) => m.id === assistantMessage.id);
    expect(shown).toMatchObject({ isStreaming: false, success: false });
  });
});
