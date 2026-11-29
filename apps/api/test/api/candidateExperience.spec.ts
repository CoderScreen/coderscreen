import { describe, expect, it } from 'vitest';
import { questionSubmissionTable } from '@coderscreen/db/questionSubmission.db';
import { and, eq } from 'drizzle-orm';
import { addQuestion, createAssessment, createSubmission } from './factories';
import { apiClient, createOrg, db, minutesFromNow } from './helpers';

describe("the candidate's start page", () => {
  it('shows who invited them and the instructions the team wrote', async () => {
    const org = await createOrg({ name: 'Acme Robotics' });
    const assessment = await createAssessment(org, {
      description: 'Use any language you like.\nLooking things up is fine.',
    });
    await addQuestion(org, assessment.id);
    const sub = await createSubmission(org, {
      assessmentId: assessment.id,
      status: 'not_started',
      startedAt: null,
      submittedAt: null,
    });

    const res = await apiClient().assessments[':subId'].take.$get({
      param: { subId: sub.id },
      query: { token: sub.accessToken },
    });
    const body = await res.json();

    expect(body).toMatchObject({
      organizationName: 'Acme Robotics',
      assessment: { description: 'Use any language you like.\nLooking things up is fine.' },
    });
  });

  it('lets the team edit those instructions', async () => {
    const org = await createOrg();
    const assessment = await createAssessment(org);

    const res = await org.api.assessments[':id'].$patch({
      param: { id: assessment.id },
      json: { description: 'Take your time.' },
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ description: 'Take your time.' });
  });
});

describe('autosave', () => {
  it('works for a question added after the candidate was invited', async () => {
    const org = await createOrg();
    const assessment = await createAssessment(org);
    // No draft rows: as if this question was added after the invite went out.
    const question = await addQuestion(org, assessment.id);
    const otherAssessment = await createAssessment(org);
    const foreignQuestion = await addQuestion(org, otherAssessment.id);
    const sub = await createSubmission(org, {
      assessmentId: assessment.id,
      status: 'in_progress',
      submittedAt: null,
      expiresAt: minutesFromNow(30),
    });
    const save = (questionId: string, code: string) =>
      apiClient().assessments[':subId'].take.save.$post({
        param: { subId: sub.id },
        query: { token: sub.accessToken },
        json: { questionId: questionId as `aq_${string}`, code },
      });

    expect((await save(question.id, 'v1')).status).toBe(200);
    expect((await save(question.id, 'v2')).status).toBe(200);
    expect((await save(foreignQuestion.id, 'nope')).status).toBe(404);

    const drafts = await db()
      .select({ code: questionSubmissionTable.code })
      .from(questionSubmissionTable)
      .where(
        and(
          eq(questionSubmissionTable.submissionId, sub.id),
          eq(questionSubmissionTable.isDraft, true)
        )
      );
    expect(drafts).toEqual([{ code: 'v2' }]);
  });
});
