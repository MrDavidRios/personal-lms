import { useState, type SyntheticEvent } from "react";
import { Page } from "@/components/Page";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { useAsyncAction } from "@/hooks/useAsyncAction";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useSession } from "@/session";

export default function SignInPage() {
  const { signIn } = useSession();
  useDocumentTitle("Sign in");
  const [username, setUsername] = useState("");
  const { pending: busy, run } = useAsyncAction({ fallback: "Could not sign in" });

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!username.trim()) return;
    void run(async () => {
      await signIn(username);
    });
  }

  return (
    <Page>
      <Card className="mx-auto max-w-sm">
        <CardHeader>
          <CardTitle>Sign in</CardTitle>
          <CardDescription>Pick a username. It's created the first time you use it.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="flex flex-col gap-4">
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
