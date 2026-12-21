import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'MetroLab • DIMENSIO — Simulador Interativo de Metrologia',
  description:
    'Simulador educacional de alta precisão integrado ao ecossistema DIMENSIO para ensino de metrologia linear, geométrica, angular e nivelamento.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body className="min-h-screen bg-[var(--lab-canvas)] font-sans text-[var(--lab-ink)] antialiased selection:bg-[#D95D00]/20 selection:text-[var(--lab-ink)]">
        {children}
      </body>
    </html>
  );
}
