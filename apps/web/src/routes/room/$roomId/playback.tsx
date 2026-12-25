import { createFileRoute, redirect } from '@tanstack/react-router';
import { RoomPlaybackView } from '@/components/recording/RoomPlaybackView';

export const Route = createFileRoute('/room/$roomId/playback')({
  // Only for the hiring team, unlike the room itself.
  beforeLoad: async ({ context, location }) => {
    const { isAuthenticated } = await context.auth;
    if (!isAuthenticated) {
      throw redirect({ to: '/login', search: { callbackUrl: location.href } });
    }
  },
  component: RoomPlaybackView,
});
