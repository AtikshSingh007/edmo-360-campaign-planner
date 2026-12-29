import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'EDMO 360 Campaign Planner — Connected University',
  description:
    'Agentic admissions campaign planner for Connected University with human-in-the-loop approvals, compliance checks, RBAC, and audit logging.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
