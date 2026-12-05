import { pageMetadata } from "@/lib/metadata";

export const generateMetadata = pageMetadata("account");

export default function Layout({ children }) {
  return children;
}
