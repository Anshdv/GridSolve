import { DIRECT_EMAIL } from "@/lib/legal";

// Fallback contact when a flow has no dedicated role address.
export function getExplorerContactEmail(): string {
  return (
    process.env.NEXT_PUBLIC_EXPLORER_CONTACT_EMAIL?.trim().toLowerCase() ||
    DIRECT_EMAIL
  );
}
