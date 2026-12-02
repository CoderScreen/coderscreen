// Mirrors the checks in AssessmentService.publishAssessment so the header can
// say what's missing instead of waiting for the API to reject the publish.
// Questions without tests are fine: they're graded by hand.
export const getPublishBlockers = (questions: unknown[] | undefined): string[] =>
  !questions || questions.length === 0 ? ['Add at least one question'] : [];
