import { useEffect, useState } from 'react';
import { copyText } from '../lib/clipboard';
import { Icon, type IconName } from './Icon';

/** Copies `text()` and confirms it for a moment. */
export function CopyButton({ label, icon = 'copy', text }: { label: string; icon?: IconName; text: () => string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <button type="button" className="button button-quiet" onClick={async () => setCopied(await copyText(text()))}>
      <Icon name={copied ? 'check' : icon} />
      {copied ? 'Copied' : label}
    </button>
  );
}
