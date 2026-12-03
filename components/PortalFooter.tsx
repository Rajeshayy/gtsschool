import { PortalLogo } from "@/components/PortalLogo";

export function PortalFooter({ area = "School Transport Portal" }: { area?: string }) {
  return <footer className="portal-footer">
    <div className="portal-footer-inner">
      <span><strong>The Premia Academy</strong> <span aria-hidden="true">·</span> {area}</span>
      <span className="portal-operator">
        <PortalLogo mark="operator" alt="" />
        Operated by Goutham Transport Solutions LLP
      </span>
    </div>
  </footer>;
}
