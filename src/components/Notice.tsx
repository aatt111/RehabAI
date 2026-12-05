import type { ReactNode } from 'react';

export default function Notice({ children }: { children: ReactNode }) {
  return <p className="notice" role="status">{children}</p>;
}
