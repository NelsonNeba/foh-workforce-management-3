import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@project/components/ui/button';
import { useIsPwaMode } from '../lib/use-pwa';

type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

/** Snooze is sticky on purpose: a prompt that returns every page load gets dismissed on reflex. */
const SNOOZE_KEY = 'd3-install-snoozed';

const hintFor = () => {
  const ua = navigator.userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return 'Tap Share, then “Add to Home Screen”.';
  if (/android/.test(ua)) return 'Tap Install, or use your browser menu and choose “Install app”.';
  return 'Use the install icon in your browser address bar.';
};

/**
 * Install prompt. Inert until the owner enables the PWA under Settings -> Mobile: only then does the
 * browser fire `beforeinstallprompt`. Nothing renders on the server or once installed.
 */
export function InstallAppPopover() {
  const installed = useIsPwaMode();
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [hint, setHint] = useState('');
  const [snoozed, setSnoozed] = useState(true);

  useEffect(() => {
    setSnoozed(localStorage.getItem(SNOOZE_KEY) === '1');
    setHint(hintFor());
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPrompt);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  if (installed || snoozed || !hint) return null;

  const dismiss = () => {
    localStorage.setItem(SNOOZE_KEY, '1');
    setSnoozed(true);
  };

  return (
    <div className="fixed inset-x-3 bottom-[calc(3.5rem+env(safe-area-inset-bottom)+0.5rem)] z-50 flex items-start gap-3 rounded-xl border border-border bg-card p-3 shadow-lg sm:inset-x-auto sm:bottom-20 sm:right-4 sm:w-72 print:hidden">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">Install this app</p>
        <p className="mt-0.5 text-xs text-muted-foreground">Your shifts one tap away - full screen, no browser bar.</p>
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
        <div className="mt-2.5 flex gap-2">
          {prompt && (
            <Button
              className="h-11 sm:h-9 rounded-full px-4 text-xs font-normal"
              onClick={async () => {
                await prompt.prompt();
                await prompt.userChoice;
                setPrompt(null);
                dismiss();
              }}
            >
              Install
            </Button>
          )}
          <Button variant="outline" className="h-11 sm:h-9 rounded-full px-4 text-xs font-normal" onClick={dismiss}>
            Not now
          </Button>
        </div>
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss the install prompt"
        className="rounded-full p-1 text-muted-foreground hover:text-foreground"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
