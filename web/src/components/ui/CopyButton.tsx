/**
 * Copies text to the clipboard and confirms it. If the browser blocks clipboard access the
 * user is told to copy by hand, instead of seeing a false "Copied".
 */
import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from './Button';

export function CopyButton({
  value,
  label = 'Copy',
  ariaLabel,
}: {
  value: string;
  label?: string;
  /** Distinguishes several copy buttons on one screen for screen readers. */
  ariaLabel?: string;
}) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Could not copy automatically. Select the text and copy it yourself.');
    }
  };

  return (
    <Button size="sm" aria-label={ariaLabel} onClick={() => void copy()}>
      {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      {copied ? 'Copied' : label}
    </Button>
  );
}
