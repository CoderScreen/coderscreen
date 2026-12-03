import { LandingCTA } from './LandingCTA';
import { LandingFAQ } from './LandingFAQ';
import { LandingHero } from './LandingHero';
import { LandingIntegrations } from './LandingIntegrations';
import { LandingPlatform } from './LandingPlatform';
import { LandingPricing } from './LandingPricing';
import { LandingSteps } from './LandingSteps';

export const LandingPageView = () => {
  return (
    <div className='min-h-screen bg-white'>
      <LandingHero />
      <LandingPlatform />
      <LandingSteps />
      <LandingIntegrations />
      <LandingPricing framed />
      <LandingFAQ />
      <LandingCTA />
    </div>
  );
};
