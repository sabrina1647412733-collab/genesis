import type { ReactNode } from 'react';
export default function ResearchRail({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <aside className="research-rail">
      <span className="rail-eyebrow">{eyebrow}</span>
      <h2>{title}</h2>
      {children}
      <p className="rail-footer">
        GENESIS
        <br />
        输入 · 方法 · 结果可追溯
      </p>
    </aside>
  );
}
