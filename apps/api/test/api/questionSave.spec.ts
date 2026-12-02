import { assessmentQuestionTable } from '@coderscreen/db/assessmentQuestion.db';
import { questionLibraryTable } from '@coderscreen/db/questionLibrary.db';
import { questionLibraryTestCaseTable } from '@coderscreen/db/questionLibraryTestCase.db';
import { asc, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { createAssessment } from './factories';
import { createOrg, db } from './helpers';

// The question editor saves everything with one button: details, signature
// and the full list of test cases in a single request.

const testCasesOf = (questionId: string) =>
  db()
    .select()
    .from(questionLibraryTestCaseTable)
    .where(eq(questionLibraryTestCaseTable.questionId, questionId as never))
    .orderBy(asc(questionLibraryTestCaseTable.position));

const addSignature = {
  functionName: 'add',
  parameters: [
    { name: 'a', type: 'int' },
    { name: 'b', type: 'int' },
  ],
  returnType: 'int',
};

describe('saving a question with its test cases', () => {
  it('creates a library question and its tests together', async () => {
    const org = await createOrg();

    const res = await org.api.questions.$post({
      json: {
        title: 'Add',
        ...addSignature,
        testCases: [
          { args: [1, 2], expectedReturn: 3 },
          { args: [5, 5], expectedReturn: 10, isHidden: true, label: 'Secret' },
        ],
      },
    });
    expect(res.status).toBe(201);
    const question = await res.json();

    const cases = await testCasesOf(question.id);
    expect(cases.map((c) => [c.args, c.expectedReturn, c.isHidden, c.position])).toEqual([
      [[1, 2], 3, false, 0],
      [[5, 5], 10, true, 1],
    ]);
  });

  it('creates an assessment question and its tests together', async () => {
    const org = await createOrg();
    const assessment = await createAssessment(org);

    const res = await org.api.assessments[':id'].questions.$post({
      param: { id: assessment.id },
      json: {
        title: 'Add',
        description: {},
        position: 0,
        ...addSignature,
        testCases: [{ args: [1, 2], expectedReturn: 3 }],
      },
    });
    expect(res.status).toBe(201);
    const link = await res.json();

    expect(await testCasesOf(link.questionId)).toHaveLength(1);
  });

  it('saves nothing when one test case is wrong, and says which', async () => {
    const org = await createOrg();
    const assessment = await createAssessment(org);

    const res = await org.api.assessments[':id'].questions.$post({
      param: { id: assessment.id },
      json: {
        title: 'Add',
        description: {},
        position: 0,
        ...addSignature,
        testCases: [
          { args: [1, 2], expectedReturn: 3 },
          { args: [1], expectedReturn: 3 },
        ],
      },
    });

    expect(res.status).toBe(400);
    expect((await res.json()) as unknown).toMatchObject({
      message: expect.stringContaining('Test case 2'),
    });
    const links = await db()
      .select()
      .from(assessmentQuestionTable)
      .where(eq(assessmentQuestionTable.assessmentId, assessment.id));
    expect(links).toHaveLength(0);
  });

  it('updates, adds, removes and reorders tests in one save, keeping ids of the ones it keeps', async () => {
    const org = await createOrg();
    const created = await (
      await org.api.questions.$post({
        json: {
          title: 'Add',
          ...addSignature,
          testCases: [
            { args: [1, 2], expectedReturn: 3, label: 'first' },
            { args: [2, 2], expectedReturn: 4, label: 'second' },
            { args: [3, 3], expectedReturn: 6, label: 'third' },
          ],
        },
      })
    ).json();
    const [first, , third] = await testCasesOf(created.id);

    const res = await org.api.questions[':id'].$patch({
      param: { id: created.id },
      json: {
        title: 'Add two numbers',
        testCases: [
          { id: third.id, args: [3, 3], expectedReturn: 6, label: 'third', isHidden: true },
          { args: [0, 0], expectedReturn: 0, label: 'new' },
          { id: first.id, args: [1, 2], expectedReturn: 3, label: 'first, renamed' },
        ],
      },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as unknown as { testCases: { id: string }[] };

    const cases = await testCasesOf(created.id);
    // The editor needs the new case's id back, or saving again would add it twice.
    expect(body.testCases.map((c) => c.id)).toEqual(cases.map((c) => c.id));
    expect(cases.map((c) => [c.label, c.position, c.isHidden])).toEqual([
      ['third', 0, true],
      ['new', 1, false],
      ['first, renamed', 2, false],
    ]);
    expect(cases[0].id).toBe(third.id);
    expect(cases[2].id).toBe(first.id);
    const [question] = await db()
      .select()
      .from(questionLibraryTable)
      .where(eq(questionLibraryTable.id, created.id));
    expect(question.title).toBe('Add two numbers');
  });

  it('keeps tests that were updated to fit a new signature, instead of deleting them', async () => {
    const org = await createOrg();
    const assessment = await createAssessment(org);
    const link = await (
      await org.api.assessments[':id'].questions.$post({
        param: { id: assessment.id },
        json: {
          title: 'Add',
          description: {},
          position: 0,
          ...addSignature,
          testCases: [{ args: [1, 2], expectedReturn: 3 }],
        },
      })
    ).json();
    const [existing] = await testCasesOf(link.questionId);

    const res = await org.api.assessments[':id'].questions[':questionId'].$patch({
      param: { id: assessment.id, questionId: link.id },
      json: {
        points: 250,
        parameters: [...addSignature.parameters, { name: 'c', type: 'int' }],
        testCases: [{ id: existing.id, args: [1, 2, 3], expectedReturn: 6 }],
      },
    });
    expect(res.status).toBe(200);

    const cases = await testCasesOf(link.questionId);
    expect(cases).toHaveLength(1);
    expect(cases[0]).toMatchObject({ id: existing.id, args: [1, 2, 3], expectedReturn: 6 });
    expect(await res.json()).toMatchObject({ points: 250 });
  });

  it("rolls back the points change when the tests don't fit the signature", async () => {
    const org = await createOrg();
    const assessment = await createAssessment(org);
    const link = await (
      await org.api.assessments[':id'].questions.$post({
        param: { id: assessment.id },
        json: { title: 'Add', description: {}, position: 0, points: 100, ...addSignature },
      })
    ).json();

    const res = await org.api.assessments[':id'].questions[':questionId'].$patch({
      param: { id: assessment.id, questionId: link.id },
      json: { points: 999, testCases: [{ args: ['one', 2], expectedReturn: 3 }] },
    });

    expect(res.status).toBe(400);
    const [row] = await db()
      .select()
      .from(assessmentQuestionTable)
      .where(eq(assessmentQuestionTable.id, link.id));
    expect(row.points).toBe(100);
  });

  it('ignores test case ids that belong to another question', async () => {
    const org = await createOrg();
    const other = await (
      await org.api.questions.$post({
        json: { title: 'Other', ...addSignature, testCases: [{ args: [1, 1], expectedReturn: 2 }] },
      })
    ).json();
    const [foreign] = await testCasesOf(other.id);
    const mine = await (
      await org.api.questions.$post({ json: { title: 'Mine', ...addSignature } })
    ).json();

    await org.api.questions[':id'].$patch({
      param: { id: mine.id },
      json: { testCases: [{ id: foreign.id, args: [9, 9], expectedReturn: 18 }] },
    });

    expect((await testCasesOf(other.id))[0]).toMatchObject({ id: foreign.id, args: [1, 1] });
    const added = await testCasesOf(mine.id);
    expect(added).toHaveLength(1);
    expect(added[0].id).not.toBe(foreign.id);
  });
});
