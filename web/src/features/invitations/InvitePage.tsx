/**
 * Landing page for invitation links. Shows who invited the visitor, then lets them sign in or
 * create an account (returning here afterwards) and join the workspace.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Button } from '@/components/ui/Button';
import { ErrorState, Skeleton } from '@/components/ui/StateViews';
import { AuthLayout } from '@/features/auth/AuthLayout';
import { SESSION_KEY, useSession } from '@/features/auth/useSession';
import { ApiError, apiRequest } from '@/lib/apiClient';
import { errorMessage } from '@/lib/formErrors';

interface InvitationPreview {
  organizationName: string;
  invitedBy: string;
  email: string;
  role: string;
  expiresAt: string;
}

export function InvitePage() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: session } = useSession();
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const preview = useQuery({
    queryKey: ['invitation', token],
    queryFn: () => apiRequest<InvitationPreview>(`/invitations/${token}`),
    retry: false,
  });

  if (preview.isPending) {
    return (
      <AuthLayout title="Checking invitation">
        <Skeleton className="h-20" />
      </AuthLayout>
    );
  }

  if (preview.error) {
    const expired = preview.error instanceof ApiError && preview.error.status === 404;
    return (
      <AuthLayout
        title={expired ? 'This invitation is no longer valid' : 'Could not load the invitation'}
        subtitle={
          expired
            ? 'It may have expired, been revoked or already been used. Ask your admin for a new one.'
            : undefined
        }
      >
        {expired ? (
          <Link to="/" className="font-medium text-accent hover:underline">
            Go to KeyRelay
          </Link>
        ) : (
          <ErrorState error={preview.error} onRetry={() => void preview.refetch()} />
        )}
      </AuthLayout>
    );
  }

  const invitation = preview.data;
  const here = { from: `/invite/${token}` };
  const wrongAccount = session && session.user.email !== invitation.email;

  const join = async () => {
    setJoining(true);
    setJoinError(null);
    try {
      const result = await apiRequest<{ organizationId: string }>(`/invitations/${token}/accept`, {
        method: 'POST',
      });
      await queryClient.invalidateQueries({ queryKey: SESSION_KEY });
      navigate(`/w/${result.organizationId}`, { replace: true });
    } catch (error) {
      setJoinError(errorMessage(error));
      setJoining(false);
    }
  };

  return (
    <AuthLayout
      title={`Join ${invitation.organizationName}`}
      subtitle={`${invitation.invitedBy} invited ${invitation.email} to join as ${invitation.role}.`}
    >
      {joinError && (
        <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-danger">
          {joinError}
        </p>
      )}
      {!session ? (
        <div className="flex flex-col gap-2">
          <Link
            to="/signup"
            state={here}
            className="inline-flex h-9 items-center justify-center rounded-control bg-accent font-medium text-accent-ink hover:bg-accent-hover"
          >
            Create an account
          </Link>
          <Link
            to="/login"
            state={here}
            className="inline-flex h-9 items-center justify-center rounded-control border border-border-strong font-medium hover:bg-subtle"
          >
            I already have an account
          </Link>
          <p className="text-[13px] text-ink-muted">
            Use {invitation.email} so the invitation matches.
          </p>
        </div>
      ) : wrongAccount ? (
        <p role="alert" className="text-ink-muted">
          You are signed in as {session.user.email}, but this invitation is for {invitation.email}.
          Sign out and use the invited address to join.
        </p>
      ) : (
        <Button variant="primary" loading={joining} onClick={() => void join()}>
          Join {invitation.organizationName}
        </Button>
      )}
    </AuthLayout>
  );
}
