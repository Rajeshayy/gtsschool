import Link from "next/link";

export function DashboardCard({
  icon,
  title,
  count,
  subtitle,
  href,
  tone = "blue",
}: {
  icon: string;
  title: string;
  count: number | string;
  subtitle?: string;
  href?: string;
  tone?: "blue" | "green" | "amber" | "red";
}) {
  const inner = (
    <div className="admin-kpi-card">
      <div>
        <div className="admin-kpi-title">{title}</div>
        <div className="admin-kpi-count">{count}</div>
        {subtitle && <div className="admin-kpi-sub">{subtitle}</div>}
      </div>
      <div className={`admin-kpi-icon ${tone === "blue" ? "" : tone}`} aria-hidden="true">
        {icon}
      </div>
    </div>
  );

  if (href) {
    return (
      <Link href={href} style={{ textDecoration: "none", color: "inherit" }}>
        {inner}
      </Link>
    );
  }

  return inner;
}
