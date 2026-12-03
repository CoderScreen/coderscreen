'use client';

import { Badge } from '@coderscreen/ui/badge';
import { ToggleGroup, ToggleGroupItem } from '@coderscreen/ui/toggle-group';
import {
  RemixiconComponentType,
  RiBaseStationLine,
  RiCheckLine,
  RiCustomerServiceLine,
  RiFileList3Line,
  RiGlobalLine,
  RiHistoryLine,
  RiSwap2Line,
  RiTeamLine,
  RiTerminalWindowFill,
} from '@remixicon/react';
import { useState } from 'react';
import { siteConfig } from '@/lib/siteConfig';
import { cx } from '@/lib/utils';
import { Eyebrow, Frame, PillLink, TwoToneHeading } from './primitives';

const LIMIT_MAP = {
  live_interviews: {
    icon: RiTerminalWindowFill,
    label: 'Live Interview',
    renews: true,
  },
  assessment_invites: {
    icon: RiFileList3Line,
    label: 'Assessment Invite',
    renews: true,
  },
  team_members: {
    icon: RiTeamLine,
    label: 'Team Member',
    renews: false,
  },
};

// Feature mapping for each plan
const PLAN_FEATURE_MAP: Record<
  'free' | 'starter' | 'scale' | 'enterprise',
  Array<{
    icon: RemixiconComponentType;
    label: string;
    subText?: string;
    soon?: boolean;
  }>
> = {
  free: [
    { icon: RiHistoryLine, label: 'Review after the interview' },
    { icon: RiGlobalLine, label: 'Editor, whiteboard and AI chat' },
    { icon: RiCustomerServiceLine, label: 'Community Support' },
  ],
  starter: [
    { icon: RiHistoryLine, label: 'Review after the interview' },
    {
      icon: RiGlobalLine,
      label: 'Advanced Interviews',
      subText: 'Multi-file & framework support. (React, Next.js, etc.)',
    },
    {
      icon: RiBaseStationLine,
      label: 'API Access',
      subText: 'Access to our API for custom integrations',
    },
    {
      icon: RiCustomerServiceLine,
      label: 'Basic Support',
    },
  ],
  scale: [
    { icon: RiHistoryLine, label: 'Review after the interview' },
    {
      icon: RiGlobalLine,
      label: 'Advanced Interviews',
      subText: 'Multi-file & framework support. (React, Next.js, etc.)',
    },
    {
      icon: RiBaseStationLine,
      label: 'API Access',
      subText: 'Access to our API for custom integrations',
    },
    { icon: RiSwap2Line, label: 'ATS integrations', soon: true },
    {
      icon: RiCustomerServiceLine,
      label: 'Dedicated Support',
    },
  ],
  enterprise: [
    { icon: RiHistoryLine, label: 'Review after the interview' },
    {
      icon: RiGlobalLine,
      label: 'Advanced Interviews',
      subText: 'Multi-file & framework support. (React, Next.js, etc.)',
    },
    {
      icon: RiBaseStationLine,
      label: 'API Access',
      subText: 'Access to our API for custom integrations',
    },
    { icon: RiSwap2Line, label: 'ATS integrations', soon: true },
    {
      icon: RiCustomerServiceLine,
      label: 'Whiteglove Support',
    },
  ],
};

// Pricing plans data with monthly and yearly pricing
const PRICING_PLANS: {
  name: string;
  group: string;
  monthlyPrice: string;
  yearlyPrice: string;
  period: string;
  description: string;
  cta: string;
  popular: boolean;
  limit: {
    team_members: number;
    live_interviews: number;
    assessment_invites: number;
  };
}[] = [
  {
    name: 'Basic',
    monthlyPrice: '$0',
    yearlyPrice: '$0',
    period: 'forever',
    description: 'For your first few interviews each month',
    cta: 'Get started',
    popular: false,
    group: 'free',
    limit: {
      team_members: 1,
      live_interviews: 3,
      assessment_invites: 5,
    },
  },
  {
    name: 'Starter',
    monthlyPrice: '$50',
    yearlyPrice: '$500',
    period: 'per month',
    description: 'For engineering teams ready to scale their hiring process',
    cta: 'Get started',
    popular: false,
    group: 'starter',
    limit: {
      team_members: 5,
      live_interviews: 20,
      assessment_invites: 25,
    },
  },
  {
    name: 'Scale',
    monthlyPrice: '$350',
    yearlyPrice: '$3500',
    period: 'per month',
    description: 'For teams hiring engineers every month',
    cta: 'Get started',
    popular: true,
    group: 'scale',
    limit: {
      team_members: 25,
      live_interviews: 200,
      assessment_invites: 150,
    },
  },
  {
    name: 'Enterprise',
    monthlyPrice: 'Custom',
    yearlyPrice: 'Custom',
    period: 'per year',
    description: 'For large tech companies and enterprise engineering teams',
    cta: 'Contact sales',
    popular: false,
    group: 'enterprise',
    limit: {
      team_members: -1,
      live_interviews: -1,
      assessment_invites: -1,
    },
  },
];

export const LandingPricing = ({ framed = false }: { framed?: boolean }) => {
  const [isYearly, setIsYearly] = useState(true);

  const content = (
    <div>
      <div className='flex flex-col justify-between gap-6 px-6 pb-12 pt-20 md:px-10 md:pt-24 lg:flex-row lg:items-end'>
        <div>
          <Eyebrow className='mb-5'>Pricing</Eyebrow>
          <TwoToneHeading lead='Start free.' trail='Upgrade when you hire more.' />
        </div>

        <div className='flex flex-col items-start gap-2 lg:items-end'>
          <ToggleGroup
            type='single'
            value={isYearly ? 'yearly' : 'monthly'}
            onValueChange={(value: string) => setIsYearly(value === 'yearly')}
          >
            <ToggleGroupItem value='monthly'>Monthly</ToggleGroupItem>
            <ToggleGroupItem value='yearly' className='flex items-center gap-1'>
              Yearly
              <Badge variant='success' className='text-xs'>
                2 months free
              </Badge>
            </ToggleGroupItem>
          </ToggleGroup>

          <p className='text-xs text-gray-500'>
            {isYearly
              ? 'Yearly quotas are pooled. Use them whenever you’re hiring.'
              : 'Quotas reset every month.'}
          </p>
        </div>
      </div>

      <ul className='grid grid-cols-1 gap-px border-t border-gray-200 bg-gray-200 sm:grid-cols-2 lg:grid-cols-4'>
        {PRICING_PLANS.slice(0, 4).map((plan) => {
          const isEnterprise = plan.name === 'Enterprise';
          const isFree = plan.monthlyPrice === '$0';
          const yearlyQuota = isYearly && !isFree;
          return (
            <li
              key={plan.name}
              className={cx('flex flex-col p-6', plan.popular ? 'bg-[#f6f7f9]' : 'bg-white')}
            >
              <div className='flex items-center justify-between'>
                <h3 className='text-lg font-medium tracking-tight text-gray-950'>{plan.name}</h3>
                {plan.popular && (
                  <span className='rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary'>
                    Most popular
                  </span>
                )}
              </div>
              <p className='mt-1 min-h-10 text-sm text-gray-500'>{plan.description}</p>

              <p className='mt-6 flex items-baseline gap-1.5'>
                <span className='text-4xl font-medium tracking-[-0.03em] text-gray-950'>
                  {isEnterprise
                    ? 'Custom'
                    : isFree
                      ? 'Free'
                      : isYearly
                        ? plan.yearlyPrice
                        : plan.monthlyPrice}
                </span>
                {!isEnterprise && (
                  <span className='text-sm text-gray-500'>
                    {isYearly && !isFree ? '/year' : plan.period}
                  </span>
                )}
              </p>

              <PillLink
                href={
                  isEnterprise ? siteConfig.external.contactSales : siteConfig.external.getStarted
                }
                variant={plan.popular ? 'accent' : 'outline'}
                className='mt-6 w-full justify-center'
              >
                {plan.cta}
              </PillLink>

              <ul className='mt-8 space-y-3 border-t border-gray-200 pt-6 text-sm'>
                {Object.entries(LIMIT_MAP).map(([key, { label, renews }]) => {
                  const rawValue = plan.limit[key as keyof typeof plan.limit];
                  const value =
                    rawValue === -1 ? 'Unlimited' : rawValue * (yearlyQuota && renews ? 12 : 1);
                  const plural =
                    typeof value === 'string' || (typeof value === 'number' && value > 1);
                  return (
                    <li key={key} className='flex gap-2.5'>
                      <RiCheckLine
                        className='mt-0.5 size-4 shrink-0 text-gray-400'
                        aria-hidden='true'
                      />
                      <span className='text-gray-700'>
                        {value} {label.toLowerCase()}
                        {plural ? 's' : ''}
                        {renews && rawValue !== -1 && (
                          <span className='text-gray-400'> / {yearlyQuota ? 'year' : 'month'}</span>
                        )}
                      </span>
                    </li>
                  );
                })}
                {PLAN_FEATURE_MAP[plan.group as keyof typeof PLAN_FEATURE_MAP].map((feature) => (
                  <li key={feature.label} className='flex gap-2.5'>
                    <RiCheckLine
                      className='mt-0.5 size-4 shrink-0 text-gray-400'
                      aria-hidden='true'
                    />
                    <span className={feature.soon ? 'text-gray-400' : 'text-gray-700'}>
                      {feature.label}
                      {feature.soon && (
                        <span className='ml-1.5 rounded-full bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-500'>
                          Coming soon
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
    </div>
  );

  return framed ? (
    <Frame id='pricing'>{content}</Frame>
  ) : (
    <section id='pricing' className='w-full'>
      {content}
    </section>
  );
};
