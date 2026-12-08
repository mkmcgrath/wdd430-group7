import { useState } from 'react';
import { Button, LiveRegion } from '../../components/ui';
import { inviteUrl } from './seats';

export type CopyInviteLinkProps = { code: string };

/** FR-ROOM-4: copies `/r/:code`; the result is announced politely (NFR-A11Y-6). */
export function CopyInviteLink({ code }: CopyInviteLinkProps) {
  const [message, setMessage] = useState('');

  async function copy() {
    try {
      await navigator.clipboard.writeText(inviteUrl(code));
      setMessage('Link copied');
    } catch {
      setMessage("Couldn't copy the link. Copy the address from your browser instead.");
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="secondary" onClick={() => void copy()}>
        Copy invite link
      </Button>
      <LiveRegion visuallyHidden={false}>
        {message && <span className="text-sm text-slate-700">{message}</span>}
      </LiveRegion>
    </div>
  );
}
