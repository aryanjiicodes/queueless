import { Navigate, Route, Routes } from 'react-router-dom';
import { QueuelessLogo } from './components/brand/QueuelessLogo';
import { isSupabaseConfigured } from './lib/supabase';

function SliceZeroBootstrapView() {
  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col">
      <header className="px-page-x py-gutter-md bg-surface-card border-b border-border-subtle flex items-center justify-between">
        <QueuelessLogo />
        <span className="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded-xs bg-primary-tint text-on-primary-tint font-label text-label-sm">
          <span className="w-1.5 h-1.5 rounded-full bg-primary" aria-hidden="true" />
          Slice 0 Ready
        </span>
      </header>

      <main className="flex-1 flex items-center justify-center p-gutter-xl">
        <article className="w-full max-w-[520px] rounded-lg bg-accent border border-primary/20 overflow-hidden">
          <div className="bg-primary text-on-primary p-gutter-lg border-b border-dashed border-accent/40 flex items-center justify-between">
            <div>
              <p className="font-label text-label-sm text-accent">Your turn. Your time.</p>
              <h1 className="font-headline text-headline-lg text-on-primary mt-1">
                Queueless Foundation
              </h1>
            </div>
            <span className="px-gutter-sm py-gutter-xs rounded-xs bg-accent text-on-accent font-mono text-token-mono">
              SLICE-0
            </span>
          </div>

          <div className="bg-primary-tint p-gutter-lg flex flex-col gap-gutter-md">
            <p className="font-body text-body-md text-on-surface">
              Concept B design tokens, typography, routing, and Supabase client configuration are
              initialized.
            </p>

            <div className="grid grid-cols-2 gap-gutter-sm">
              <div className="p-gutter-md rounded-sm bg-surface-card border border-border-subtle">
                <p className="font-label text-label-sm text-on-surface-muted">Supabase env</p>
                <p className="font-headline text-title-md text-on-surface mt-1">
                  {isSupabaseConfigured ? 'Configured' : 'Pending .env.local'}
                </p>
              </div>
              <div className="p-gutter-md rounded-sm bg-surface-card border border-border-subtle">
                <p className="font-label text-label-sm text-on-surface-muted">Next vertical slice</p>
                <p className="font-headline text-title-md text-primary mt-1">Library Queue</p>
              </div>
            </div>
          </div>
        </article>
      </main>
    </div>
  );
}

export function App() {
  return (
    <Routes>
      <Route path="/" element={<SliceZeroBootstrapView />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
