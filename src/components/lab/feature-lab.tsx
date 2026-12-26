import { useEffect, useRef, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { timeAgo } from '@/lib/time';
import { cn } from '@/lib/utils';

type LabStatus = 'idle' | 'proposing' | 'pending_review' | 'accepting' | 'denying';

interface LabData {
  status: LabStatus;
  interactive?: boolean;
  log_tail?: string[];
  current?: {
    title?: string;
    description?: string;
    source?: string;
    proposed_at?: string;
    files_changed?: string[];
  };
  history?: { title?: string; outcome: string }[];
}

const STATUS_LABELS: Record<LabStatus, string> = {
  idle: 'IDLE',
  proposing: 'PROPOSING',
  pending_review: 'READY FOR REVIEW',
  accepting: 'MERGING TO MAIN',
  denying: 'REVERTING',
};

const DOTS: Partial<Record<LabStatus, string>> = {
  proposing: 'animate-[lab-pulse_1.5s_ease-in-out_infinite] bg-orange',
  pending_review: 'bg-green',
  accepting: 'animate-[lab-pulse_1s_ease-in-out_infinite] bg-green',
  denying: 'animate-[lab-pulse_1s_ease-in-out_infinite] bg-red',
};

const POLL_INTERVAL = 5000;

function Notice({
  title,
  detail,
  className,
}: {
  title: string;
  detail?: string;
  className?: string;
}) {
  return (
    <>
      <p className={cn('mb-1 font-sans text-[0.95rem] text-muted-foreground', className)}>
        {title}
      </p>
      {detail && <p className="font-mono text-[0.7rem] text-fg-tertiary">{detail}</p>}
    </>
  );
}

function Spinner() {
  return (
    <div className="mx-auto mb-4 size-6 animate-[lab-spin_0.8s_linear_infinite] rounded-full border-2 border-t-purple" />
  );
}

function Log({ lines }: { lines: string[] }) {
  const ref = useRef<HTMLPreElement>(null);
  useEffect(() => {
    ref.current!.scrollTop = ref.current!.scrollHeight;
  }, [lines]);
  return (
    <pre
      ref={ref}
      className="mt-6 max-h-[200px] overflow-y-auto rounded-lg border bg-surface p-4 text-left font-mono text-[0.65rem] leading-[1.6] break-all whitespace-pre-wrap text-fg-tertiary empty:hidden"
    >
      {lines.join('\n')}
    </pre>
  );
}

function Review({
  proposal,
  interactive,
  onSent,
}: {
  proposal: NonNullable<LabData['current']>;
  interactive: boolean;
  onSent: (status: LabStatus) => void;
}) {
  const [action, setAction] = useState<'accept' | 'deny' | null>(null);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (action) input.current?.focus();
  }, [action]);

  async function submit() {
    if (!action) return;
    setSending(true);
    const text = note.trim();
    try {
      const res = await fetch(`/api/feature/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(text ? { [action === 'accept' ? 'feedback' : 'reason']: text } : {}),
      });
      if (res.ok) {
        setNote('');
        setAction(null);
        onSent(action === 'accept' ? 'accepting' : 'denying');
      }
    } catch {
      // The next poll shows where things stand
    }
    setSending(false);
  }

  return (
    <Card className="rounded-2xl p-6 shadow-none backdrop-blur-[12px]">
      <div className="mb-4 flex items-center justify-between">
        <Badge className="border border-glass-border bg-purple-bg px-[0.6rem] py-[0.2rem] text-[0.6rem] tracking-[0.08em] text-purple">
          {proposal.source}
        </Badge>
        <span className="font-mono text-[0.6rem] text-fg-quaternary">
          {proposal.proposed_at ? timeAgo(proposal.proposed_at) : ''}
        </span>
      </div>
      <h2 className="mb-3 font-heading text-[1.2rem] font-semibold text-foreground">
        {proposal.title || 'Untitled'}
      </h2>
      <p className="mb-4 font-sans text-[0.85rem] leading-[1.6] text-muted-foreground">
        {proposal.description}
      </p>

      <div className="mb-5 flex flex-wrap gap-[0.4rem] font-mono text-[0.65rem] text-fg-tertiary">
        {proposal.files_changed?.map((file) => (
          <code key={file} className="rounded-xs bg-code px-[0.4rem] py-[0.15rem]">
            {file}
          </code>
        ))}
      </div>

      {interactive && (
        <div className="flex gap-3">
          <Button
            variant="success"
            size="action"
            className="flex-1"
            onClick={() => setAction('accept')}
          >
            Keep
          </Button>
          <Button
            variant="destructive"
            size="action"
            className="flex-1"
            onClick={() => setAction('deny')}
          >
            Remove
          </Button>
        </div>
      )}

      {action && (
        <div className="mt-4">
          <Textarea
            ref={input}
            className="resize-y rounded-lg bg-surface p-3 text-[0.85rem] placeholder:text-fg-quaternary focus:border-purple-dim focus:outline-none"
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={
              action === 'accept'
                ? 'Describe improvements you want (or leave empty to accept as-is)...'
                : 'Why are you removing this? (helps avoid similar proposals)...'
            }
          />
          <Button
            variant="soft"
            size="action"
            className="mt-2 w-full flex-1"
            disabled={sending}
            onClick={submit}
          >
            {sending ? 'Sending...' : 'Submit'}
          </Button>
        </div>
      )}
    </Card>
  );
}

/** Review desk for features Claude proposes. Private builds only. */
export function FeatureLab() {
  const [data, setData] = useState<LabData>();

  useEffect(() => {
    let live = true;
    const poll = async () => {
      try {
        const res = await fetch('/api/feature/current');
        if (res.ok && live) setData(await res.json());
      } catch {
        // Keep showing the last answer
      }
    };
    poll();
    const timer = setInterval(poll, POLL_INTERVAL);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);

  const status = data?.status;

  return (
    <div className="mx-auto max-w-[560px] px-6 py-8">
      <div className="mb-8">
        <h1 className="mb-2 font-heading text-[1.5rem] font-bold text-foreground">Feature Lab</h1>
        <div className="flex items-center gap-2">
          <span
            className={cn(
              'size-2 shrink-0 rounded-full bg-muted-foreground',
              status && DOTS[status],
            )}
          />
          <span className="font-mono text-[0.7rem] tracking-[0.08em] text-muted-foreground">
            {status ? (STATUS_LABELS[status] ?? String(status).toUpperCase()) : 'INITIALIZING'}
          </span>
        </div>
      </div>

      {status === 'idle' && (
        <div className="mb-8">
          <div className="px-4 py-12 text-center">
            <Notice
              className="mb-2"
              title="No feature proposal pending."
              detail="A new feature will appear here when one is proposed."
            />
          </div>
        </div>
      )}

      {status === 'proposing' && (
        <div className="mb-8">
          <div className="px-4 py-12 text-center">
            <Spinner />
            <Notice
              title="Claude is building something..."
              detail="This usually takes a few minutes."
            />
            <Log lines={data?.log_tail ?? []} />
          </div>
        </div>
      )}

      {status === 'pending_review' && data?.current && (
        <div className="mb-8">
          <Review
            proposal={data.current}
            interactive={!!data.interactive}
            onSent={(next) => setData((d) => d && { ...d, status: next })}
          />
        </div>
      )}

      {(status === 'accepting' || status === 'denying') && (
        <div className="mb-8">
          <div className="px-4 py-12 text-center">
            <Spinner />
            <Notice
              title={
                status === 'accepting'
                  ? 'Merging to main and deploying...'
                  : 'Reverting and proposing next...'
              }
            />
          </div>
        </div>
      )}

      <div className="mt-8 border-t pt-6">
        <h3 className="mb-4 font-mono text-[0.7rem] font-bold tracking-[0.08em] text-fg-quaternary uppercase">
          History
        </h3>
        <div className="flex flex-col gap-2">
          {data?.history?.length === 0 && (
            <p className="font-mono text-[0.7rem] text-fg-quaternary">No proposals yet.</p>
          )}
          {data?.history
            ?.slice(-10)
            .reverse()
            .map((item, i) => (
              <div key={i} className="flex items-center gap-3 py-2 text-[0.8rem]">
                <span
                  className={cn(
                    'size-1.5 shrink-0 rounded-full',
                    item.outcome === 'accepted' && 'bg-green',
                    item.outcome === 'denied' && 'bg-red',
                  )}
                />
                <span className="min-w-0 flex-1 truncate font-sans text-muted-foreground">
                  {item.title || 'Untitled'}
                </span>
                <span className="shrink-0 font-mono text-[0.6rem] tracking-[0.05em] text-fg-quaternary uppercase">
                  {item.outcome}
                </span>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
