import { getWebSession } from "@/lib/webAuth";
import { redirect } from "next/navigation";
import HomeClient from "./HomeClient";

export default async function HomePage() {
  if (!(await getWebSession())) {
    redirect("/login");
  }

  return <HomeClient />;
}
