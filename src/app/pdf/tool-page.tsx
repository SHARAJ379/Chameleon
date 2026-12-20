import { useEffect, type ReactNode } from 'react';
import { OfflineBadge } from '../offline-badge.tsx';
import { PrivacyPanel } from '../privacy-panel.tsx';

export function ToolPage({
  title,
  intro,
  children,
}: {
  title: string;
  intro: string;
  children: ReactNode;
}) {
  useEffect(() => {
    const previous = document.title;
    document.title = `${title} | Chameleon`;
    return () => {
      document.title = previous;
    };
  }, [title]);

  return (
    <div className="flex flex-col gap-8 pt-6">
      <div>
        <h1 className="text-4xl leading-none sm:text-6xl">{title}</h1>
        <p className="mt-3 max-w-[56ch] text-lg">{intro}</p>
        <OfflineBadge />
      </div>
      {children}
      <PrivacyPanel />
    </div>
  );
}
