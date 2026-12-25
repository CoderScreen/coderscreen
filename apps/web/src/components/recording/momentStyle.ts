/** The dot color of a moment on the timeline and in the list. */
export const momentColor = (type: string): string => {
  switch (type) {
    case 'run':
      return 'bg-emerald-500';
    case 'ai_prompt':
      return 'bg-violet-500';
    case 'ended':
      return 'bg-gray-900';
    default:
      return 'bg-gray-400';
  }
};
