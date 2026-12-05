import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Vercel AI SDK Research Agent',
  description:
    'Multi-step ToolLoopAgent & structured Research Brief workbench powered by Vercel AI SDK v7 and AI Gateway.',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-zinc-950 font-sans text-zinc-100">{children}</body>
    </html>
  );
}
