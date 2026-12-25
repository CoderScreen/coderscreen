import { Eyebrow, Frame, TwoToneHeading } from '@/components/landing/primitives';

export const metadata = {
  title: 'Privacy policy - CoderScreen',
  description:
    'What CoderScreen collects from hiring teams and candidates, why, who sees it, and how to have it deleted.',
  alternates: {
    canonical: 'https://coderscreen.com/privacy',
  },
  openGraph: {
    url: 'https://coderscreen.com/privacy',
  },
};

const CONTACT = 'team@coderscreen.com';

const PROVIDERS = [
  ['Cloudflare', 'Runs the app, stores recordings and uploads, and runs code'],
  ['Railway', 'Hosts our database and website analytics'],
  ['Vercel', 'Hosts this website'],
  ['OpenRouter and the AI model you pick', 'Answers questions in the AI chat'],
  ['Resend', 'Sends email'],
  ['Stripe', 'Handles payments'],
  ['PostHog', 'Product analytics and session replay in the app'],
  ['Sentry', 'Error reports'],
  ['Google and GitHub', 'Sign-in, if you choose to use them'],
];

export default function PrivacyPage() {
  return (
    <div className='min-h-screen bg-white'>
      <Frame divider={false}>
        <header className='px-6 pb-14 pt-16 md:px-10 md:pt-20'>
          <Eyebrow className='mb-5'>Privacy policy</Eyebrow>
          <TwoToneHeading
            as='h1'
            lead='What we collect, and why.'
            trail='For hiring teams and candidates.'
          />
          <p className='mt-6 text-sm text-gray-500'>Last updated December 25, 2026</p>
        </header>
      </Frame>

      <Frame>
        <div className='px-6 py-12 md:px-10'>
          <div className='prose prose-gray max-w-3xl prose-headings:font-medium prose-a:text-primary'>
            <p>
              CoderScreen is a tool companies use to run coding interviews and assessments. This
              page covers coderscreen.com and app.coderscreen.com.
            </p>

            <h2>If you are a candidate</h2>
            <p>
              The company interviewing you decides what to ask, who sees your work and how it is
              used. We store and process it for them. Questions about a hiring decision should go to
              that company.
            </p>
            <h3>Interviews and assessments are recorded</h3>
            <p>
              When you join a live interview or start an assessment, you agree to the session being
              recorded. The recording is a history of what happened on the page, with times and who
              did it. In a live interview it covers:
            </p>
            <ul>
              <li>every change to the code and files, including text that was later deleted</li>
              <li>code runs and their output</li>
              <li>the whiteboard and the question&apos;s instructions</li>
              <li>messages to the AI assistant and its replies</li>
              <li>when each person joined and left</li>
            </ul>
            <p>In an assessment it covers:</p>
            <ul>
              <li>every change to your answers, including text that was later deleted</li>
              <li>when you paste something, and how long it was</li>
              <li>when you leave the assessment&apos;s browser tab and come back</li>
              <li>switching question or language, running tests and submitting</li>
            </ul>
            <p>
              Recordings do not include audio, video or anything outside the page: we can tell that
              you left the tab, not where you went. They are there so the hiring team can review
              your work later. If you would rather not be recorded, don&apos;t join or start, and
              ask the company for another way to interview.
            </p>
            <h3>What else we store about candidates</h3>
            <ul>
              <li>your name and email address, from you or the company that invited you</li>
              <li>assessment answers, test results, and when you started and finished</li>
              <li>notes, scores and decisions the hiring team writes</li>
            </ul>

            <h2>If you use CoderScreen to hire</h2>
            <p>
              We store your name, email address, organization, team members, and the interviews,
              questions and assessments you create. Stripe handles payments; we never see your full
              card number.
            </p>

            <h2>Data we collect from everyone</h2>
            <ul>
              <li>
                <strong>Usage analytics.</strong> In the app, PostHog tells us which pages and
                features are used. This includes session replays: a reconstruction of the pages you
                see and what you click. What people write is hidden in them: form fields, code, code
                output and AI chat messages. Other things on the page, such as names, can be visible
                to us. On this website we use Umami, which does not use cookies.
              </li>
              <li>
                <strong>Error reports and logs.</strong> Technical details such as your browser, the
                page and the time of a request, so we can fix problems and prevent abuse.
              </li>
              <li>
                <strong>Cookies and browser storage.</strong> To keep you signed in, remember the
                name you joined with, and for the analytics above. We don&apos;t use advertising
                cookies.
              </li>
            </ul>

            <h2>AI chat</h2>
            <p>
              When someone asks the AI assistant a question during an interview, we send the
              question, the chat so far, the instructions and the code in the room to the AI model
              through OpenRouter, to get an answer. Nothing is sent if the AI chat isn&apos;t used.
            </p>

            <h2>Who can see your data</h2>
            <p>
              The hiring team that runs the interview or assessment, and the few people at
              CoderScreen who keep the service running, when they need to. We don&apos;t sell
              personal data. We share it only with the providers that help us run the service, or
              when the law requires it:
            </p>
            <ul>
              {PROVIDERS.map(([name, use]) => (
                <li key={name}>
                  <strong>{name}.</strong> {use}
                </li>
              ))}
            </ul>
            <p>These providers may process data in the United States and other countries.</p>

            <h2>How long we keep it</h2>
            <p>
              Interviews and assessments are kept until the hiring team deletes them or closes their
              account. Their recordings are deleted with them, within about a day, and after three
              years at the latest.
            </p>

            <h2>Your choices</h2>
            <p>
              You can ask to see, correct or delete your personal data, or object to how it is used.
              Email <a href={`mailto:${CONTACT}`}>{CONTACT}</a>. If you are a candidate, we may need
              to pass your request to the company that interviewed you, since the data is theirs.
              Depending on where you live, you may also be able to complain to your local data
              protection authority.
            </p>

            <h2>Changes and contact</h2>
            <p>
              If we change this policy we will update this page and the date at the top. Questions
              are welcome at <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
            </p>
          </div>
        </div>
      </Frame>
    </div>
  );
}
