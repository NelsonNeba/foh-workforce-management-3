import { createFileRoute, redirect } from '@tanstack/react-router';
import { meQuery } from '../../lib/queries';

export const Route = createFileRoute('/_app/')({
  beforeLoad: async ({ context }) => {
    const me = await context.queryClient.fetchQuery(meQuery);
    throw redirect({ to: me.isAdmin ? '/schedule' : '/me' });
  },
});
