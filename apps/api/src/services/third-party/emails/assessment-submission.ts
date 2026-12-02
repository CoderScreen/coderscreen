import { emailButton, emailLayout } from '@coderscreen/email/layout';

interface AssessmentSubmissionEmailParams {
  org_name: string;
  candidate_name: string;
  candidate_email: string;
  assessment_title: string;
  score: number | null;
  max_score: number | null;
  submitted_at: string;
  view_link: string;
  ended_by?: 'submitted' | 'expired';
  /** Answers the team still has to score by hand. */
  awaiting_grade_count?: number;
}

const formatScore = (score: number | null, maxScore: number | null, awaiting: number): string => {
  if (score == null || maxScore == null) return 'Not scored';
  if (awaiting > 0) {
    return `${score} / ${maxScore} so far · ${awaiting} answer${awaiting === 1 ? '' : 's'} to grade`;
  }
  return `${score} / ${maxScore}`;
};

const formatDate = (iso: string): string => {
  try {
    return new Date(iso).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'UTC',
      timeZoneName: 'short',
    });
  } catch {
    return iso;
  }
};

export function buildAssessmentSubmissionEmail(params: AssessmentSubmissionEmailParams) {
  const score = formatScore(params.score, params.max_score, params.awaiting_grade_count ?? 0);
  const submitted = formatDate(params.submitted_at);
  const expired = params.ended_by === 'expired';
  const copy = expired
    ? {
        subject: `${params.candidate_name} ran out of time on ${params.assessment_title}`,
        heading: 'Assessment time ran out',
        verb: 'ran out of time on',
        endedLabel: 'Time ran out',
        note: '<p style="margin:12px 0 0;font-size:14px;line-height:22px;color:#726b65;">The score counts the answers they submitted before the timer ended.</p>',
      }
    : {
        subject: `${params.candidate_name} submitted ${params.assessment_title}`,
        heading: 'New assessment submission',
        verb: 'just submitted',
        endedLabel: 'Submitted',
        note: '',
      };

  return {
    subject: copy.subject,
    html: emailLayout(`
          <tr>
            <td style="padding:36px 36px 8px;">
              <h1 style="margin:0;font-size:20px;font-weight:600;color:#0a0806;">${copy.heading}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:0 36px 24px;">
              <p style="margin:0;font-size:14px;line-height:22px;color:#726b65;"><strong style="color:#0a0806;">${params.candidate_name}</strong> ${copy.verb} <strong style="color:#0a0806;">${params.assessment_title}</strong>.</p>${copy.note}
            </td>
          </tr>
          <tr>
            <td style="padding:0 36px 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f8f7f6;border:1px solid #e5e1dd;border-radius:6px;">
                <tr>
                  <td style="padding:14px 18px;border-bottom:1px solid #e5e1dd;">
                    <p style="margin:0;font-size:12px;color:#726b65;text-transform:uppercase;letter-spacing:0.04em;">Candidate</p>
                    <p style="margin:4px 0 0;font-size:14px;color:#0a0806;">${params.candidate_name} &lt;${params.candidate_email}&gt;</p>
                  </td>
                </tr>
                <tr>
                  <td style="padding:14px 18px;border-bottom:1px solid #e5e1dd;">
                    <p style="margin:0;font-size:12px;color:#726b65;text-transform:uppercase;letter-spacing:0.04em;">Score</p>
                    <p style="margin:4px 0 0;font-size:14px;color:#0a0806;font-weight:600;">${score}</p>
                  </td>
                </tr>
                <tr>
                  <td style="padding:14px 18px;">
                    <p style="margin:0;font-size:12px;color:#726b65;text-transform:uppercase;letter-spacing:0.04em;">${copy.endedLabel}</p>
                    <p style="margin:4px 0 0;font-size:14px;color:#0a0806;">${submitted}</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:0 36px 24px;">
              ${emailButton(params.view_link, 'View submission')}
            </td>
          </tr>
          <tr>
            <td style="padding:0 36px 36px;border-top:1px solid #e5e1dd;">
              <p style="margin:16px 0 0;font-size:12px;line-height:18px;color:#726b65;">You're receiving this because you're a member of ${params.org_name} on CoderScreen.</p>
            </td>
          </tr>`),
  };
}
