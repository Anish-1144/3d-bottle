import { redirect } from "next/navigation";

/** App routes use `/orders`; `/order` is a convenient alias. */
export default function OrderAliasPage() {
  redirect("/orders");
}
