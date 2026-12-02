import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { addQuestion, addTestCases, createAssessment, createSubmission } from './factories';
import { apiClient, createOrg, minutesAgo } from './helpers';

// A 1x1 transparent PNG.
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

describe('images in question descriptions', () => {
  it('uploads an image and serves it back', async () => {
    const org = await createOrg();

    const res = await org.api.assets.image.$put({ json: { data: PNG } });
    expect(res.status).toBe(201);
    const { key, url } = (await res.json()) as { key: string; url: string };
    expect(url.endsWith(key)).toBe(true);

    const file = await SELF.fetch(`http://api.test/assets/files/${key}`);
    expect(file.status).toBe(200);
    expect(file.headers.get('content-type')).toBe('image/png');
    expect((await file.arrayBuffer()).byteLength).toBeGreaterThan(0);
  });

  it('only takes raster images', async () => {
    const org = await createOrg();

    const svg = await org.api.assets.image.$put({
      json: { data: `data:image/svg+xml;base64,${btoa('<svg onload="alert(1)"/>')}` },
    });
    const html = await org.api.assets.image.$put({
      json: { data: `data:text/html;base64,${btoa('<script>alert(1)</script>')}` },
    });

    expect([svg.status, html.status]).toEqual([400, 400]);
  });

  it('needs a signed-in user to upload', async () => {
    const res = await apiClient().assets.image.$put({ json: { data: PNG } });
    expect(res.status).toBe(401);
  });
});

describe('starting from a blank editor', () => {
  it('gives candidates an empty editor but still grades with the tests', async () => {
    const org = await createOrg();
    const assessment = await createAssessment(org, { allowedLanguages: ['python'] });
    const blank = await addQuestion(org, assessment.id, {
      question: { functionName: 'add', returnType: 'int', blankStarter: true },
    });
    await addTestCases(blank.questionId);
    const stub = await addQuestion(org, assessment.id, {
      position: 1,
      question: { functionName: 'add', returnType: 'int' },
    });
    await addTestCases(stub.questionId);
    const sub = await createSubmission(org, {
      assessmentId: assessment.id,
      status: 'in_progress',
      selectedLanguage: 'python',
      submittedAt: null,
      startedAt: minutesAgo(1),
    });

    const body = await (
      await apiClient().assessments[':subId'].take.$get({
        param: { subId: sub.id },
        query: { token: sub.accessToken },
      })
    ).json();
    if (!('assessment' in body)) throw new Error('assessment did not load');
    const [first, second] = body.assessment.questions;

    expect(first).toMatchObject({ gradedBy: 'tests', resolvedStarterCode: { python: '' } });
    expect(second.resolvedStarterCode.python).toContain('def add(');
  });

  it('is saved with the question', async () => {
    const org = await createOrg();

    const created = await (
      await org.api.questions.$post({
        json: { title: 'Add', functionName: 'add', returnType: 'int', blankStarter: true },
      })
    ).json();
    expect(created).toMatchObject({ blankStarter: true });

    const updated = await (
      await org.api.questions[':id'].$patch({
        param: { id: created.id },
        json: { blankStarter: false },
      })
    ).json();
    expect(updated).toMatchObject({ blankStarter: false });
  });
});
