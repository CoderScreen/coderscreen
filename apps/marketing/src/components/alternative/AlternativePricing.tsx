'use client';

import { ToggleGroup, ToggleGroupItem } from '@coderscreen/ui/toggle-group';
import { RiCheckLine } from '@remixicon/react';
import { useState } from 'react';
import { Frame, SectionHeader } from '@/components/landing/primitives';
import type { CompetitorData } from '@/lib/alternativeConfig';
import { cx } from '@/lib/utils';

export const AlternativePricing = ({ competitor }: { competitor: CompetitorData }) => {
  const [selectedPlanIndex, setSelectedPlanIndex] = useState(0);
  const plans = competitor.pricing.plans;
  const plan = plans[selectedPlanIndex];

  const columns = [
    {
      name: 'CoderScreen',
      price: plan.coderScreenPrice,
      features: plan.coderScreenFeatures,
      us: true,
    },
    {
      name: competitor.displayName,
      price: plan.competitorPrice,
      features: plan.competitorFeatures,
    },
  ];

  return (
    <Frame>
      <SectionHeader
        eyebrow='Pricing'
        lead={competitor.pricing.title}
        description={competitor.pricing.description}
      />
      {plans.length > 1 && (
        <div className='-mt-4 px-6 pb-8 md:px-10'>
          <ToggleGroup
            type='single'
            value={plan.name}
            onValueChange={(value) => {
              const index = plans.findIndex((p) => p.name === value);
              if (index >= 0) setSelectedPlanIndex(index);
            }}
          >
            {plans.map((p) => (
              <ToggleGroupItem key={p.name} value={p.name}>
                {p.name}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      )}

      <ul className='grid grid-cols-1 gap-px border-y border-gray-200 bg-gray-200 md:grid-cols-2'>
        {columns.map((column) => (
          <li
            key={column.name}
            className={cx('px-6 py-8 md:px-10', column.us ? 'bg-[#f6f7f9]' : 'bg-white')}
          >
            <p className={cx('text-sm font-medium', column.us ? 'text-gray-950' : 'text-gray-500')}>
              {column.name}
            </p>
            <p className='mt-3 text-4xl font-medium tracking-[-0.03em] text-gray-950'>
              {column.price}
            </p>
            <ul className='mt-6 space-y-3 border-t border-gray-200 pt-6 text-sm'>
              {column.features.map((feature) => (
                <li key={feature} className='flex gap-2.5'>
                  <RiCheckLine
                    className='mt-0.5 size-4 shrink-0 text-gray-400'
                    aria-hidden='true'
                  />
                  <span className={column.us ? 'text-gray-700' : 'text-gray-500'}>{feature}</span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      <div className='h-16' />
    </Frame>
  );
};
