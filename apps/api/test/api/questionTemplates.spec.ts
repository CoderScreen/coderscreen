import { assessmentQuestionTable } from '@coderscreen/db/assessmentQuestion.db';
import { questionLibraryTable } from '@coderscreen/db/questionLibrary.db';
import { questionLibraryTestCaseTable } from '@coderscreen/db/questionLibraryTestCase.db';
import { asc, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { addQuestion, addTestCases, createAssessment, createTemplate } from './factories';
import { createOrg, db } from './helpers';

const uniqueTitle = (name: string) => `${name} ${Math.random().toString(36).slice(2, 8)}`;

const testCasesOf = (questionId: string) =>
  db()
    .select()
    .from(questionLibraryTestCaseTable)
    .where(eq(questionLibraryTestCaseTable.questionId, questionId as never))
    .orderBy(asc(questionLibraryTestCaseTable.position));

describe('question templates', () => {
  it('lists templates with their example tests, but never the hidden ones', async () => {
    const org = await createOrg();
    const template = await createTemplate(uniqueTitle('Add Two Numbers'));

    const res = await org.api.questions.templates.$get();
    expect(res.status).toBe(200);
    const listed = (await res.json()).find((t) => t.id === template.id);

    expect(listed).toMatchObject({
      title: template.title,
      functionName: 'add',
      testCaseCount: 3,
      hiddenTestCaseCount: 1,
      exampleTestCases: [
        { args: [1, 2], expectedReturn: 3 },
        { args: [2, 2], expectedReturn: 4 },
      ],
    });
    expect(JSON.stringify(listed)).not.toContain('Secret');
  });

  it("adds a template to an assessment as the org's own copy, with every test", async () => {
    const org = await createOrg();
    const assessment = await createAssessment(org);
    const template = await createTemplate(uniqueTitle('Add Two Numbers'));

    const res = await org.api.assessments[':id'].questions['from-template'].$post({
      param: { id: assessment.id },
      json: { templateId: template.id, position: 0 },
    });
    expect(res.status).toBe(201);
    const link = await res.json();

    expect(link).toMatchObject({ assessmentId: assessment.id, title: template.title, points: 100 });
    expect(link.questionId).not.toBe(template.id);

    const [copy] = await db()
      .select()
      .from(questionLibraryTable)
      .where(eq(questionLibraryTable.id, link.questionId as never));
    expect(copy).toMatchObject({ organizationId: org.id, isPublic: false, functionName: 'add' });

    const copied = await testCasesOf(copy.id);
    expect(copied.map((tc) => [tc.args, tc.expectedReturn, tc.isHidden])).toEqual([
      [[1, 2], 3, false],
      [[2, 2], 4, false],
      [[40, 2], 42, true],
    ]);
    expect(copied.map((tc) => tc.id)).not.toContain(template.testCases[0].id);
  });

  it('copies a template into the question library', async () => {
    const org = await createOrg();
    const template = await createTemplate(uniqueTitle('Add Two Numbers'));

    const res = await org.api.questions.templates[':id'].copy.$post({
      param: { id: template.id },
    });
    expect(res.status).toBe(201);
    const copy = await res.json();

    const library = await (await org.api.questions.$get()).json();
    expect(library.map((q) => q.id)).toContain(copy.id);
    expect(await testCasesOf(copy.id)).toHaveLength(3);
  });

  it('keeps edits to the copy away from the template', async () => {
    const org = await createOrg();
    const template = await createTemplate(uniqueTitle('Add Two Numbers'));
    const copy = await (
      await org.api.questions.templates[':id'].copy.$post({ param: { id: template.id } })
    ).json();
    const [firstCase] = await testCasesOf(copy.id);

    await org.api.questions[':id'].$patch({
      param: { id: copy.id },
      json: { title: 'Our version' },
    });
    await org.api.questions[':id']['test-cases'][':testCaseId'].$delete({
      param: { id: copy.id, testCaseId: firstCase.id },
    });

    const [after] = await db()
      .select()
      .from(questionLibraryTable)
      .where(eq(questionLibraryTable.id, template.id));
    expect(after.title).toBe(template.title);
    expect(await testCasesOf(template.id)).toHaveLength(3);
  });

  it("can't copy another org's private question as if it were a template", async () => {
    const owner = await createOrg();
    const other = await createOrg();
    const assessment = await createAssessment(owner);
    const link = await addQuestion(owner, assessment.id);

    const res = await other.api.questions.templates[':id'].copy.$post({
      param: { id: link.questionId },
    });

    expect(res.status).toBe(404);
  });
});

describe('templates are read-only', () => {
  it('rejects edits to a template and its tests', async () => {
    const org = await createOrg();
    const template = await createTemplate(uniqueTitle('Add Two Numbers'));
    const [visible] = template.testCases;

    const results = await Promise.all([
      org.api.questions[':id'].$patch({ param: { id: template.id }, json: { title: 'Hijacked' } }),
      org.api.questions[':id']['test-cases'].$post({
        param: { id: template.id },
        json: { args: [0, 0], expectedReturn: 1 },
      }),
      org.api.questions[':id']['test-cases'][':testCaseId'].$patch({
        param: { id: template.id, testCaseId: visible.id },
        json: { expectedReturn: 999 },
      }),
      org.api.questions[':id']['test-cases'][':testCaseId'].$delete({
        param: { id: template.id, testCaseId: visible.id },
      }),
    ]);

    expect(results.map((r) => r.status)).toEqual([404, 404, 404, 404]);
    const cases = await testCasesOf(template.id);
    expect(cases).toHaveLength(3);
    expect(cases[0].expectedReturn).toBe(3);
  });
});

describe("another org's questions", () => {
  it("can't have their test cases added, changed or deleted", async () => {
    const owner = await createOrg();
    const intruder = await createOrg();
    const assessment = await createAssessment(owner);
    const link = await addQuestion(owner, assessment.id);
    await addTestCases(link.questionId, 2);
    const [target] = await testCasesOf(link.questionId);

    const intruderAssessment = await createAssessment(intruder);
    const intruderLink = await addQuestion(intruder, intruderAssessment.id);

    const results = await Promise.all([
      intruder.api.questions[':id']['test-cases'].$post({
        param: { id: link.questionId },
        json: { args: [], expectedReturn: 1 },
      }),
      intruder.api.questions[':id']['test-cases'][':testCaseId'].$patch({
        param: { id: link.questionId, testCaseId: target.id },
        json: { isHidden: false, label: 'changed' },
      }),
      intruder.api.questions[':id']['test-cases'][':testCaseId'].$delete({
        param: { id: link.questionId, testCaseId: target.id },
      }),
      // Through the intruder's own assessment, pointing at the owner's test case.
      intruder.api.assessments[':id'].questions[':questionId']['test-cases'][':testCaseId'].$patch({
        param: { id: intruderAssessment.id, questionId: intruderLink.id, testCaseId: target.id },
        json: { label: 'changed' },
      }),
      intruder.api.assessments[':id'].questions[':questionId']['test-cases'][':testCaseId'].$delete(
        {
          param: { id: intruderAssessment.id, questionId: intruderLink.id, testCaseId: target.id },
        }
      ),
    ]);

    expect(results.map((r) => r.status)).toEqual([404, 404, 404, 404, 404]);
    const cases = await testCasesOf(link.questionId);
    expect(cases).toHaveLength(2);
    expect(cases[0]).toMatchObject({ id: target.id, label: target.label });
  });

  it("can't have questions added to their assessments", async () => {
    const owner = await createOrg();
    const intruder = await createOrg();
    const assessment = await createAssessment(owner);
    const template = await createTemplate(uniqueTitle('Add Two Numbers'));
    const intruderAssessment = await createAssessment(intruder);
    const intruderLink = await addQuestion(intruder, intruderAssessment.id);

    const results = await Promise.all([
      intruder.api.assessments[':id'].questions['from-template'].$post({
        param: { id: assessment.id },
        json: { templateId: template.id, position: 0 },
      }),
      intruder.api.assessments[':id'].questions.link.$post({
        param: { id: assessment.id },
        json: { libraryQuestionId: intruderLink.questionId as never, position: 0 },
      }),
      intruder.api.assessments[':id'].questions.$post({
        param: { id: assessment.id },
        json: {
          title: 'Injected',
          description: {},
          functionName: 'f',
          parameters: [],
          returnType: 'int',
          position: 0,
        },
      }),
    ]);

    expect(results.map((r) => r.status)).toEqual([404, 404, 404]);
    const links = await db()
      .select()
      .from(assessmentQuestionTable)
      .where(eq(assessmentQuestionTable.assessmentId, assessment.id));
    expect(links).toHaveLength(0);
  });
});
