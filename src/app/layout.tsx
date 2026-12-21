import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'MetroLab — Simulador Interativo de Metrologia',
  description:
    'Simulador educacional de alta precisão para instrumentos de metrologia linear, comparação geométrica, medição angular e nível de precisão.',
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
