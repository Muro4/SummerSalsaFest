import { pageMetadata } from "@/lib/metadata";

export const generateMetadata = pageMetadata("tickets");

export default function Layout({ children }) {
  return children;
}
