import { completeWebLogin } from "@/lib/webLogin";

export function POST(request: Request) {
  return completeWebLogin(request, "google");
}
