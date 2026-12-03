import Image from "next/image";
import type { CSSProperties } from "react";

export function PortalLogo({
  mark = "school",
  alt,
  style,
}: {
  mark?: "school" | "operator";
  alt?: string;
  style?: CSSProperties;
}) {
  if (mark === "operator") {
    return <Image src="/gts-logo.png" alt={alt ?? "Goutham Transport Solutions LLP"} width={200} height={238} style={style} unoptimized />;
  }
  return <Image src="/premia-logo.png" alt={alt ?? "The Premia Academy"} width={704} height={282} style={style} unoptimized />;
}
