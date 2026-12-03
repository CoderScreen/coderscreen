import { FaqSection } from '@/components/common/FaqSection';

const FAQ_ITEMS = [
  {
    question: 'Do you offer a free plan?',
    answer:
      'Yes. Our Basic tier includes the core features and allows up to three interviews per month. No credit card is required and you can upgrade to the Starter or Scale plan at any time.',
  },
  {
    question: 'Can I upgrade, downgrade, or cancel anytime?',
    answer:
      'Yes. You can upgrade to access more features or usage, downgrade if your needs change, or cancel anytime. Any unused time is prorated and credited where applicable.',
  },
  {
    question: 'What languages and frameworks are supported?',
    answer:
      'We support TypeScript, Python, JavaScript, Go, Rust, Java, C, C++, PHP, Ruby, Bash, and are constantly adding more. Our platform supports multi-file projects, whiteboard sessions, and automated grading via test cases.',
  },
  {
    question: 'Can I organize and reuse interview questions?',
    answer:
      'Yes. The Question Library lets you tag, categorize, and template prompts with markdown, visuals, and starter code to reuse across interviews.',
  },
  {
    question: 'Can I look back at an interview after it ends?',
    answer:
      'Yes. Ended interviews stay open in read-only mode, so the final code, whiteboard and output are where you left them. Your notes stay editable, and the summary page keeps the interview details and your final notes.',
  },
  {
    question: 'Can I connect CoderScreen to our own tools?',
    answer:
      'Paid plans include API access, so you can pull interview and assessment data into your own workflows. Built-in ATS integrations for Greenhouse, Lever and Ashby are next on our roadmap.',
  },
  {
    question: 'Are there discounts for startups, nonprofits, or education?',
    answer:
      'Yes. We offer discounted plans for startup teams, educational institutions, and nonprofits. Please contact us to confirm eligibility and pricing.',
  },
];

export const LandingFAQ = () => <FaqSection items={FAQ_ITEMS} />;
