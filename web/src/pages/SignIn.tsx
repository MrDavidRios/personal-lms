import { useState, type SyntheticEvent } from "react";
import { toast } from "sonner";
import { Page } from "@/components/Page";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { errorMessage } from "@/lib/errors";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useSession } from "@/session";

export default function SignInPage() {
  const { signIn } = useSession();
  useDocumentTitle("Sign in");
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!username.trim()) return;
    setBusy(true);
    try {
      await signIn(username);
    } catch (err) {
      toast.error(errorMessage(err, "Could not sign in"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page>
      <Card className="mx-auto max-w-sm">
        <CardHeader>
          <CardTitle>Sign in</CardTitle>
          <CardDescription>Pick a username. It's created the first time you use it.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => { void submit(e); }} className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="username">Username</Label>
              <Input id="username" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />
            </div>
            <Button type="submit" disabled={busy || !username.trim()}>
              Continue
            </Button>
          </form>
        </CardContent>
      </Card>
    </Page>
  );
}
